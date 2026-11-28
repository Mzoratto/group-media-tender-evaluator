import { createHash } from "node:crypto";
import type Decimal from "decimal.js";
import { compareScores, dec, formatCalendarDate, formatDecimal, formatMoney, formatPct, formatScore, pointsForCostGap, priceWeightSensitivity } from "@/domain/calc";
import { canonicalJson } from "@/domain/canonical-json";
import type { CriteriaStatus } from "@/domain/criteria-status";

// The recommendation memo (slice 06), built from app data only. Pure. It recommends nothing by itself:
// it lists the options, the evidence and the open questions; an approver names the option.
// Every number is a decimal string so the memo can be hashed (approval goes out of date when it changes)
// and stored as the approved snapshot.

export type MemoInputs = {
  tender: { title: string; scoreTolerancePoints: string; priceWeight: number; savingsBaselineEur: string | null; savingsBaselineLabel: string | null };
  /** Award options in neutral order: each group-wide network alone, then the best mix. */
  options: {
    id: string;
    label: string;
    kind: "network_alone" | "best_mix";
    agencies: string[];
    offerIds: string[];
    /** Expected scenario; low and high give the range. Null when incomplete. */
    totalEur: string | null;
    lowEur: string | null;
    highEur: string | null;
    score: string | null;
    components: { priceOnly: string; qualityOnly: string } | null;
    /** Hand-scored criteria, budget-weighted mean 1–5 over the option's countries. */
    criteria: { name: string; score: string | null }[];
  }[];
  flags: {
    offerId: string;
    agencyName: string;
    label: string;
    kind: "term" | "open_question";
    detail: string;
    quote: string | null;
    location: string | null;
    legal: "none" | "needs_review" | "reviewed" | "outdated";
  }[];
  openQuestions: { agencyName: string; text: string }[];
  pendingSuggestions: number;
  approvers: string[];
  /** D50: when the evaluation criteria were fixed relative to the offers. Null when the tender has no criteria. */
  criteria: CriteriaStatus | null;
  /** Entered by a person (procurement role), never computed. Null until someone enters one. */
  proposal: MemoProposal | null;
  /**
   * Slice 12: per offer, the confirmed revision its figures come from (the latest confirmed), or null for the first
   * offer. Optional: absent or without any revision, the memo (and its hash) is as before.
   */
  figures?: { agencyName: string; revision: FigureSource | null }[];
};

export type FigureSource = {
  origin: { kind: "round"; roundNo: number } | { kind: "clarification"; ref: string };
  /** Calendar date the revision was confirmed. */
  confirmedOn: string;
};

export type MemoProposal = {
  optionId: string;
  optionLabel: string;
  reasons: string;
  /** The four-eyes rule compares this with the approver. */
  proposedById: string;
  proposedByName: string;
  proposedAt: string;
};

export type MemoOption = MemoInputs["options"][number] & { complete: boolean };

export type Memo = {
  title: string;
  scoreTolerancePoints: string;
  priceWeight: number;
  options: MemoOption[];
  scoreSummary: { kind: "near_tie" | "clear" | "only" | "none"; text: string; withinTolerance: string[] };
  tradeOff: {
    cost: string[];
    agencies: string[];
    criteria: { name: string; spread: string; perOption: { label: string; score: string }[] }[];
    flags: string[];
  };
  sensitivity: string[];
  formulaEffect: string;
  savings: string[];
  risks: MemoInputs["flags"];
  openQuestions: MemoInputs["openQuestions"];
  pendingSuggestions: number;
  approvers: string[];
  proposal: MemoProposal | null;
  /**
   * Points to settle before approval, e.g. criteria changed after offers were received (D50). Present only
   * when non-empty, so the hash of a memo without open points (and its approval) is unchanged.
   */
  openPoints?: string[];
  /** Which figures each offer's numbers come from. Present only when a confirmed revision exists (slice 12). */
  figuresUsed?: string[];
};

const WORDS = ["zero", "one", "two", "three", "four", "five", "six"];
const count = (n: number): string => WORDS[n] ?? String(n);
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const LEGAL_OPEN: MemoInputs["flags"][number]["legal"][] = ["none", "needs_review", "outdated"];

function scoreSummary(options: MemoOption[], tolerance: Decimal): Memo["scoreSummary"] {
  const scored = options.flatMap((o) => (o.score ? [{ id: o.id, score: dec(o.score) }] : []));
  const result = compareScores(scored, tolerance);
  const label = (id: string): string => options.find((o) => o.id === id)?.label ?? id;
  if (!result) return { kind: "none", text: "No option has a complete score yet.", withinTolerance: [] };
  if (result.kind === "only") return { kind: "only", text: `Only ${label(result.bestId)} has a complete score.`, withinTolerance: result.withinTolerance };
  if (result.kind === "clear") {
    return {
      kind: "clear",
      text: `${label(result.bestId)} has the highest score, ${formatScore(result.diffPoints)} points above ${label(result.nextId)}.`,
      withinTolerance: result.withinTolerance,
    };
  }
  const group = result.withinTolerance;
  const lowest = group.map((id) => dec(scored.find((s) => s.id === id)?.score.toString() ?? "0")).reduce((a, b) => (b.lessThan(a) ? b : a));
  const spread = dec(scored.find((s) => s.id === result.bestId)?.score.toString() ?? "0").minus(lowest);
  const who = group.length === options.length ? `All ${count(group.length)} options are` : `${group.map(label).join(" and ")} are`;
  return {
    kind: "near_tie",
    text: `${who} effectively equal on score: they are within ${formatScore(spread)} points of each other (score tolerance ${formatScore(tolerance)} points). The decision rests on the trade-off below.`,
    withinTolerance: group,
  };
}

/**
 * Cost of each option, lowest first. Every percentage has one base, the cheapest single network (the same
 * base as the scenario cards), and the line names it.
 */
function costLines(options: MemoOption[]): string[] {
  const priced = options.filter((o) => o.totalEur).sort((a, b) => dec(a.totalEur ?? "0").comparedTo(dec(b.totalEur ?? "0")));
  const networks = priced.filter((o) => o.kind === "network_alone");
  const base = networks[0];
  const lines = priced.map((o) => {
    const total = dec(o.totalEur ?? "0");
    if (!base) return `${o.label}: ${formatMoney(total, "EUR")}.`;
    if (o === base) return `${o.label}: ${formatMoney(total, "EUR")}, the cheapest single network.`;
    const baseTotal = dec(base.totalEur ?? "0");
    const diff = total.minus(baseTotal);
    const pct = formatPct(diff.abs().dividedBy(baseTotal).times(100), 2);
    return `${o.label}: ${formatMoney(total, "EUR")}, ${formatMoney(diff.abs(), "EUR")} (${pct}) ${diff.isNegative() ? "below" : "above"} the cheapest single network.`;
  });
  return [...lines, ...options.filter((o) => !o.totalEur).map((o) => `${o.label}: total incomplete.`)];
}

function criteriaDifferences(options: MemoOption[]): Memo["tradeOff"]["criteria"] {
  const names = [...new Set(options.flatMap((o) => o.criteria.map((c) => c.name)))];
  return names
    .map((name) => {
      const raw = options.flatMap((o) => {
        const s = o.criteria.find((c) => c.name === name)?.score;
        return s ? [{ label: o.label, score: dec(s) }] : [];
      });
      const values = raw.map((p) => p.score);
      const spread = values.length < 2 ? dec("0") : values.reduce((a, b) => (b.greaterThan(a) ? b : a)).minus(values.reduce((a, b) => (b.lessThan(a) ? b : a)));
      return { name, spread, perOption: raw.map((p) => ({ label: p.label, score: formatScore(p.score) })) };
    })
    .filter((c) => c.perOption.length >= 2)
    .sort((a, b) => b.spread.comparedTo(a.spread) || a.name.localeCompare(b.name))
    .slice(0, 2)
    .map((c) => ({ name: c.name, spread: formatScore(c.spread), perOption: c.perOption }));
}

function flagLines(options: MemoOption[], flags: MemoInputs["flags"]): string[] {
  return options.map((o) => {
    const open = flags.filter((f) => o.offerIds.includes(f.offerId) && LEGAL_OPEN.includes(f.legal));
    const terms = open.filter((f) => f.kind === "term").length;
    const waiting = open.filter((f) => f.legal === "needs_review" || f.legal === "outdated").length;
    return `${o.label}: ${plural(open.length, "open flag", "open flags")} (${plural(terms, "term to negotiate", "terms to negotiate")}, ${plural(open.length - terms, "open question", "open questions")}); ${waiting} waiting for Legal.`;
  });
}

function sensitivityLines(options: MemoOption[], priceWeight: number): string[] {
  const withParts = options.flatMap((o) => (o.components ? [{ id: o.id, priceOnly: dec(o.components.priceOnly), qualityOnly: dec(o.components.qualityOnly) }] : []));
  if (withParts.length === 0) return ["The price-weight sensitivity needs complete scores."];
  const label = (id: string): string => options.find((o) => o.id === id)?.label ?? id;
  const result = priceWeightSensitivity(withParts, dec(String(priceWeight)));
  if (result.segments.length === 1) {
    return [`No price weight between 0% and 100% changes which option ranks first (${label(result.segments[0].leaderId)}).`];
  }
  const pct = (d: Decimal): string => `${formatDecimal(d, 1)}%`;
  const lines = result.segments.map((s) => {
    if (s.from.isZero()) return `${label(s.leaderId)} ranks first if price is weighted at ${pct(s.to)} or less.`;
    if (s.to.equals(100)) return `${label(s.leaderId)} ranks first if price is weighted at ${pct(s.from)} or more.`;
    return `${label(s.leaderId)} ranks first if price is weighted between ${pct(s.from)} and ${pct(s.to)}.`;
  });
  return [...lines, `Other weights are scaled proportionally; the current price weight is ${priceWeight}%.`];
}

function savingsLines(options: MemoOption[], tender: MemoInputs["tender"]): string[] {
  if (!tender.savingsBaselineEur) return [];
  const baseline = dec(tender.savingsBaselineEur);
  return options
    .filter((o) => o.totalEur)
    .map((o) => {
      const saving = baseline.minus(dec(o.totalEur ?? "0"));
      const word = saving.isNegative() ? "above" : "below";
      return `${o.label}: ${formatMoney(saving.abs(), "EUR")} (${formatPct(saving.abs().dividedBy(baseline).times(100), 2)}) ${word} the baseline (${tender.savingsBaselineLabel ?? "unlabelled"}).`;
    });
}

/** "Ombrevale Media Network: Revised in round 2, confirmed 3 Dec 2026." Empty when no offer has a confirmed revision. */
function figureLines(figures: MemoInputs["figures"]): string[] {
  if (!figures?.some((f) => f.revision)) return [];
  return figures.map(({ agencyName, revision: r }) => {
    if (!r) return `${agencyName}: First offer.`;
    const from = r.origin.kind === "round" ? `Revised in round ${r.origin.roundNo}` : `From the reply to clarification ${r.origin.ref}`;
    return `${agencyName}: ${from}, confirmed ${formatCalendarDate(r.confirmedOn)}.`;
  });
}

function openPointLines(criteria: CriteriaStatus | null): string[] {
  return criteria?.kind === "changed_after_offers"
    ? [`Evaluation criteria were changed on ${criteria.fixedOn}, after the first offer was received on ${criteria.firstReceivedOn}.`]
    : [];
}

export function buildMemo(inputs: MemoInputs): Memo {
  const options: MemoOption[] = inputs.options.map((o) => ({ ...o, complete: o.totalEur !== null && o.score !== null }));
  const openPoints = openPointLines(inputs.criteria);
  const figuresUsed = figureLines(inputs.figures);
  return {
    title: inputs.tender.title,
    scoreTolerancePoints: inputs.tender.scoreTolerancePoints,
    priceWeight: inputs.tender.priceWeight,
    options,
    scoreSummary: scoreSummary(options, dec(inputs.tender.scoreTolerancePoints)),
    tradeOff: {
      cost: costLines(options),
      agencies: options.map((o) => `${o.label}: ${plural(o.agencies.length, "agency", "agencies")} to manage.`),
      criteria: criteriaDifferences(options),
      flags: flagLines(options, inputs.flags),
    },
    sensitivity: sensitivityLines(options, inputs.tender.priceWeight),
    formulaEffect: `Price is scored per country as 5 × lowest total ÷ this offer's total; with the current price weight of ${inputs.tender.priceWeight}%, a 5% cost difference is worth about ${formatDecimal(pointsForCostGap(dec("5"), inputs.tender.priceWeight), 1)} points.`,
    savings: savingsLines(options, inputs.tender),
    risks: inputs.flags.filter((f) => f.kind === "term"),
    openQuestions: inputs.openQuestions,
    pendingSuggestions: inputs.pendingSuggestions,
    approvers: inputs.approvers,
    proposal: inputs.proposal,
    ...(openPoints.length > 0 ? { openPoints } : {}),
    ...(figuresUsed.length > 0 ? { figuresUsed } : {}),
  };
}

/** Changes whenever anything shown in the memo changes; an approval is current only while it matches. */
export function memoHash(memo: Memo): string {
  return createHash("sha256").update(canonicalJson(memo)).digest("hex");
}

/**
 * Why the approval panel is locked (D23). Empty when the user may approve this option. Four eyes (D38):
 * whoever made the current procurement proposal cannot approve, whichever option is chosen.
 */
export function approvalBlockers(memo: Memo, user: { id: string; canApprove: boolean }, optionId: string): string[] {
  const blockers: string[] = [];
  if (!user.canApprove) blockers.push(`Only ${memo.approvers.join(" or ")} (approvers) can approve.`);
  else if (memo.proposal?.proposedById === user.id) {
    const others = memo.approvers.filter((name) => name !== memo.proposal?.proposedByName);
    blockers.push(
      `${memo.proposal.proposedByName} made the procurement proposal, so another approver must approve (four-eyes rule): ${others.join(" or ")}.`,
    );
  }
  const option = memo.options.find((o) => o.id === optionId);
  if (!option) blockers.push("Choose one of the listed options.");
  else if (!option.complete) blockers.push(`${option.label} has an incomplete total or score.`);
  if (memo.pendingSuggestions > 0) {
    blockers.push(`${plural(memo.pendingSuggestions, "score suggestion is", "score suggestions are")} still pending on the Scoring tab.`);
  }
  return blockers;
}
