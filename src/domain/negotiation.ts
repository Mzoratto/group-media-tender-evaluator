import type Decimal from "decimal.js";
import {
  formatMoney,
  formatPct,
  offerCosts,
  scenarioFactor,
  ZERO,
  type CountryPlan,
  type Currency,
  type FxTable,
  type OfferCostInput,
  type OfferCosts,
} from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { buildCountryTerms, buildGroupFees, type StoredField } from "@/domain/offer-terms";

// Negotiation (slice 12, pure). A revised figure changes an offer field only once a person confirms it; the agency's
// first offer is then the current fields with each revised field set back to the value its earliest confirmed revision
// replaced. Savings use the existing cost functions on the expected scenario: no new cost maths here.

export type FieldRow = StoredField & { id: string };
export type RevisionStatus = "pending" | "confirmed" | "rejected";
export type RevisionFact = { offerFieldId: string; status: RevisionStatus; oldValue: unknown; newValue: unknown; decidedAt: Date | null };

export const REVISION_SOURCE_KINDS = ["document", "note"] as const;
export type RevisionSourceKind = (typeof REVISION_SOURCE_KINDS)[number];
export const SOURCE_KIND_LABELS: Record<RevisionSourceKind, string> = { document: "Document", note: "Note" };

/** The first offer's field rows: each field with confirmed revisions holds the value its earliest confirmed revision replaced. */
export function firstOfferRows<T extends FieldRow>(rows: T[], revisions: RevisionFact[]): T[] {
  const earliest = new Map<string, RevisionFact & { decidedAt: Date }>();
  for (const r of revisions) {
    if (r.status !== "confirmed" || r.decidedAt === null) continue;
    const seen = earliest.get(r.offerFieldId);
    if (!seen || r.decidedAt < seen.decidedAt) earliest.set(r.offerFieldId, { ...r, decidedAt: r.decidedAt });
  }
  return rows.map((row) => {
    const r = earliest.get(row.id);
    return r ? { ...row, value: r.oldValue } : row;
  });
}

/** The current rows with every pending revision applied as if a person had confirmed it (a preview; nothing is saved). */
export function previewRows<T extends FieldRow>(rows: T[], revisions: RevisionFact[]): T[] {
  const pending = new Map(revisions.filter((r) => r.status === "pending").map((r) => [r.offerFieldId, r]));
  return rows.map((row) => {
    const r = pending.get(row.id);
    return r ? { ...row, value: r.newValue, reviewStatus: "corrected" } : row;
  });
}

/** Field rows to cost inputs, exactly as the tender's cost inputs are built (`readCostInputs`). */
export function costInputFromRows(rows: StoredField[], countries: string[], plans: Record<string, CountryPlan>): OfferCostInput {
  return {
    countries,
    termsByCountry: Object.fromEntries(countries.map((c) => [c, buildCountryTerms(rows, c, plans[c].currency)])),
    groupFees: buildGroupFees(rows),
  };
}

/** A total in the view: the group total in EUR, or in a country view that country's total in local currency and EUR. */
export type ScopeTotal =
  | { ok: true; eur: Decimal; local: { amount: Decimal; currency: Currency } | null }
  | { ok: false; reason: string };

export function scopeTotal(costs: OfferCosts, country: string | null): ScopeTotal {
  if (country) {
    const c = costs.byCountry[country];
    if (!c) return { ok: false, reason: `The offer does not cover ${countryName(country)}.` };
    if (c.status === "incomplete") return { ok: false, reason: `the total in ${countryName(country)} is incomplete` };
    return { ok: true, eur: c.totalEur, local: { amount: c.totalLocal, currency: c.currency } };
  }
  if (costs.group.totalEur === null) {
    const { completeCount, countryCount } = costs.group;
    const fees = costs.groupMissing.length > 0 ? "; a group-level fee is not confirmed" : "";
    return { ok: false, reason: `the group total is incomplete (${completeCount} of ${countryCount} countries complete${fees})` };
  }
  return { ok: true, eur: costs.group.totalEur, local: null };
}

export type Saving =
  | {
      comparable: true;
      firstEur: Decimal;
      currentEur: Decimal;
      savingEur: Decimal;
      /** Percent units, of the first total. */
      savingPct: Decimal;
      local: { first: Decimal; current: Decimal; saving: Decimal; currency: Currency } | null;
      formula: string;
    }
  | { comparable: false; reason: string };

/** Saving = first total − current total, in EUR (and local currency in a country view), and as % of the first total. */
export function savingAgainstFirst(first: ScopeTotal, current: ScopeTotal, country: string | null): Saving {
  if (!first.ok || !current.ok) {
    const parts = [!first.ok ? `First offer: ${first.reason}.` : null, !current.ok ? `Current offer: ${current.reason}.` : null];
    return { comparable: false, reason: `Not comparable. ${parts.filter(Boolean).join(" ")}` };
  }
  const savingEur = first.eur.minus(current.eur);
  const where = country ? ` in ${countryName(country)}` : "";
  if (first.local && current.local) {
    const saving = first.local.amount.minus(current.local.amount);
    const cur = first.local.currency;
    const savingPct = saving.dividedBy(first.local.amount).times(100);
    return {
      comparable: true,
      firstEur: first.eur,
      currentEur: current.eur,
      savingEur,
      savingPct,
      local: { first: first.local.amount, current: current.local.amount, saving, currency: cur },
      formula:
        `Saving${where} = first offer ${formatMoney(first.local.amount, cur)} − current ${formatMoney(current.local.amount, cur)} = ${formatMoney(saving, cur)}` +
        (cur === "EUR" ? "" : ` (${formatMoney(first.eur, "EUR")} − ${formatMoney(current.eur, "EUR")} = ${formatMoney(savingEur, "EUR")})`) +
        `; ${formatMoney(saving, cur)} ÷ ${formatMoney(first.local.amount, cur)} × 100 = ${formatPct(savingPct, 2)}. Expected scenario.`,
    };
  }
  const savingPct = savingEur.dividedBy(first.eur).times(100);
  return {
    comparable: true,
    firstEur: first.eur,
    currentEur: current.eur,
    savingEur,
    savingPct,
    local: null,
    formula:
      `Saving = first offer ${formatMoney(first.eur, "EUR")} − current ${formatMoney(current.eur, "EUR")} = ${formatMoney(savingEur, "EUR")}` +
      `; ${formatMoney(savingEur, "EUR")} ÷ ${formatMoney(first.eur, "EUR")} × 100 = ${formatPct(savingPct, 2)}. Expected scenario.`,
  };
}

export type OfferNegotiationFigures = {
  /** True when at least one revised figure of this offer has been confirmed. */
  hasConfirmed: boolean;
  current: ScopeTotal;
  saving: Saving;
  /** For an offer with pending revisions: the total and saving if they were all confirmed. Changes no total. */
  preview: { pendingCount: number; total: ScopeTotal; saving: Saving } | null;
};

/** One offer's saving against its first offer, and the preview of its pending revisions, in the view. */
export function offerNegotiationFigures(args: {
  plans: Record<string, CountryPlan>;
  fx: FxTable;
  countries: string[];
  rows: FieldRow[];
  revisions: RevisionFact[];
  country: string | null;
}): OfferNegotiationFigures {
  const { plans, fx, countries, rows, revisions, country } = args;
  // Expected scenario: factor 1.
  const totalOf = (r: FieldRow[]) => scopeTotal(offerCosts(plans, fx, costInputFromRows(r, countries, plans), scenarioFactor(ZERO)), country);
  const first = totalOf(firstOfferRows(rows, revisions));
  const current = totalOf(rows);
  const pendingCount = revisions.filter((r) => r.status === "pending").length;
  const previewTotal = pendingCount > 0 ? totalOf(previewRows(rows, revisions)) : null;
  return {
    hasConfirmed: revisions.some((r) => r.status === "confirmed"),
    current,
    saving: savingAgainstFirst(first, current, country),
    preview: previewTotal ? { pendingCount, total: previewTotal, saving: savingAgainstFirst(first, previewTotal, country) } : null,
  };
}

// ---------------------------------------------------------------- form input

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

type Parsed<T> = { ok: true; value: T } | { ok: false; errors: Record<string, string> };

/** A calendar date the user typed: a real date, not after today. */
function parseDate(raw: string, today: string, name: string, what: string): Parsed<string> {
  const s = raw.trim();
  const valid = ISO_DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
  if (!valid) return { ok: false, errors: { [name]: `Enter the date ${what}.` } };
  if (s > today) return { ok: false, errors: { [name]: "The date cannot be in the future." } };
  return { ok: true, value: s };
}

export function parseRoundRequest(input: { requestText: string; requestedOn: string }, today: string): Parsed<{ requestText: string; requestedOn: string }> {
  const errors: Record<string, string> = {};
  const requestText = input.requestText.trim();
  if (requestText.length < 10 || requestText.length > 4000) errors.requestText = "Write what you asked the agency (10 to 4,000 characters).";
  const date = parseDate(input.requestedOn, today, "requestedOn", "the request was sent");
  if (!date.ok) Object.assign(errors, date.errors);
  return Object.keys(errors).length > 0 || !date.ok ? { ok: false, errors } : { ok: true, value: { requestText, requestedOn: date.value } };
}

export function parseReplyDate(raw: string, requestedOn: string, today: string): Parsed<string> {
  const date = parseDate(raw, today, "receivedOn", "the reply was received");
  if (!date.ok) return date;
  if (date.value < requestedOn) return { ok: false, errors: { receivedOn: "The reply cannot be dated before the request." } };
  return date;
}

export function parseSource(input: { sourceKind: string; sourceLabel: string }): Parsed<{ sourceKind: RevisionSourceKind; sourceLabel: string }> {
  const errors: Record<string, string> = {};
  const kind = (REVISION_SOURCE_KINDS as readonly string[]).includes(input.sourceKind) ? (input.sourceKind as RevisionSourceKind) : null;
  if (!kind) errors.sourceKind = "Choose where the figure comes from: a document or a note.";
  const sourceLabel = input.sourceLabel.trim();
  if (sourceLabel.length < 3 || sourceLabel.length > 300) {
    errors.sourceLabel = "Name the document and page, or what the note records (3 to 300 characters).";
  }
  return kind && Object.keys(errors).length === 0 ? { ok: true, value: { sourceKind: kind, sourceLabel } } : { ok: false, errors };
}

export function parseRejectNote(raw: string): Parsed<string> {
  const note = raw.trim();
  if (note.length < 3 || note.length > 500) return { ok: false, errors: { note: "Say why the figure is rejected (3 to 500 characters)." } };
  return { ok: true, value: note };
}

/** The reason written on the offer field when a revised figure is confirmed. */
export function revisionReason(origin: { roundNo: number } | { clarification: true }, sourceLabel: string): string {
  return "roundNo" in origin ? `Revised in round ${origin.roundNo}: ${sourceLabel}` : `Reply to clarification: ${sourceLabel}`;
}
