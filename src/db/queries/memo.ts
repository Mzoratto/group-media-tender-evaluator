import { desc, eq } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { getReviewItems, offerFlags } from "@/db/queries/compliance";
import { getOfferComparison } from "@/db/queries/offers";
import { getScoring, optionComponents, optionIdOf, scoreOfScenario } from "@/db/queries/scoring";
import { getCostInputs } from "@/db/queries/tenders";
import { listUsers } from "@/db/queries/users";
import { memoApprovals, memoProposals } from "@/db/schema";
import { awardScenarios, dec, scenarioFactor, sum, ZERO } from "@/domain/calc";
import { FLAG_LABELS } from "@/domain/compliance-copy";
import { countryName } from "@/domain/countries";
import { criteriaFixedStatus } from "@/domain/criteria-status";
import { buildMemo, memoHash, type Memo, type MemoInputs } from "@/domain/memo";
import { tenderStatusLabel } from "@/domain/tender-status";
import { FIELD_LABELS } from "@/domain/offer-fields";
import { scenarioOffers } from "@/lib/tender-costs";

/** Everything the memo shows, read from the app's own data. Null for an unknown tender. */
export async function getMemoInputs(tenderId: string): Promise<MemoInputs | null> {
  const [inputs, scoring, comparison, reviews, users, [proposal]] = await Promise.all([
    getCostInputs(tenderId),
    getScoring(tenderId),
    getOfferComparison(tenderId),
    getReviewItems(tenderId),
    listUsers(),
    db.select().from(memoProposals).where(eq(memoProposals.tenderId, tenderId)).orderBy(desc(memoProposals.proposedAt)).limit(1),
  ]);
  if (!inputs || !scoring) return null;
  const { tender } = inputs;
  const run = (adjustPct: string) => awardScenarios(scenarioOffers(inputs, scenarioFactor(dec(adjustPct))), inputs.countries, tender.coordinationCostEur);
  const expected = run("0");
  const low = run(tender.scenarioLowPct.toString());
  const high = run(tender.scenarioHighPct.toString());
  const totalIn = (results: typeof expected, id: string) => results.find((r) => optionIdOf(r) === id)?.totalEur?.toFixed(2) ?? null;
  const price = scoring.criteria.find((c) => c.method === "price_formula");
  // The trade-off compares the quality criteria (hand-scored commercial terms are covered by the flags).
  const hand = scoring.criteria.filter((c) => c.kind === "quality");

  const options: MemoInputs["options"] = expected.map((r) => {
    const id = optionIdOf(r);
    const offerIds = [...new Set(r.perCountry.flatMap((c) => (c.offerId ? [c.offerId] : [])))];
    const budget = sum(r.perCountry.map((c) => scoring.budgetsEur[c.countryCode]));
    const criteria = hand.map((h) => {
      const parts = r.perCountry.map((c) => ({
        budget: scoring.budgetsEur[c.countryCode],
        mean: scoring.offers.find((o) => o.offerId === c.offerId)?.hand[h.id]?.aggregate?.mean ?? null,
      }));
      const complete = parts.every((p) => p.mean !== null) && !budget.isZero();
      return {
        name: h.name,
        score: complete ? parts.reduce((acc, p) => acc.plus((p.mean ?? ZERO).times(p.budget)), ZERO).dividedBy(budget).toFixed(4) : null,
      };
    });
    const components = optionComponents(r, scoring);
    return {
      id,
      label: r.label,
      kind: r.kind,
      agencies: r.agencies,
      offerIds,
      totalEur: r.totalEur?.toFixed(2) ?? null,
      lowEur: totalIn(low, id),
      highEur: totalIn(high, id),
      // Unrounded (4 dp), so differences match the score badges; the memo rounds for display.
      score: scoreOfScenario(r, scoring)?.toFixed(4) ?? null,
      components: components ? { priceOnly: components.priceOnly.toFixed(4), qualityOnly: components.qualityOnly.toFixed(4) } : null,
      criteria,
    };
  });

  const flags: MemoInputs["flags"] = comparison.flatMap((o) =>
    offerFlags(o, tender, reviews).map((f) => ({
      offerId: o.offerId,
      agencyName: o.agencyName,
      label: FLAG_LABELS[f.type],
      kind: f.kind,
      detail: f.detail,
      quote: f.quote,
      location: f.location,
      legal: f.review?.state ?? "none",
    })),
  );

  // Open questions for the agencies: what the offer does not state, tier modes the buyer had to choose (D7),
  // and values whose quote is not in the document and that nobody has checked yet.
  const openQuestions: MemoInputs["openQuestions"] = comparison.flatMap((o) =>
    o.fields.flatMap((f) => {
      const where = `${FIELD_LABELS[f.fieldKey] ?? f.fieldKey}${f.countryCode ? ` (${countryName(f.countryCode)})` : ""}`;
      const extractedMode = (f.extractedValue as { mode?: string } | null)?.mode;
      const mode = (f.value as { mode?: string } | null)?.mode;
      if (f.verification === "not_stated" && f.value === null) return [{ agencyName: o.agencyName, text: `${where}: not stated in the offer.` }];
      if (f.fieldKey === "commission" && extractedMode === "not_stated" && mode && mode !== "not_stated") {
        return [{ agencyName: o.agencyName, text: `${where}: tier mode not stated; the buyer chose "${mode.replace("_", " ")}". Confirm with the agency.` }];
      }
      if (f.verification === "unverified" && f.reviewStatus === "pending") {
        return [{ agencyName: o.agencyName, text: `${where}: quote not found in the document and not yet checked.` }];
      }
      return [];
    }),
  );

  const pendingSuggestions = scoring.offers.reduce((n, o) => n + Object.values(o.hand).filter((h) => h.suggestion?.status === "pending").length, 0);

  return {
    tender: {
      title: tender.title,
      scoreTolerancePoints: tender.scoreTolerancePoints.toFixed(2),
      priceWeight: price?.weight ?? 0,
      savingsBaselineEur: tender.savingsBaselineEur?.toFixed(2) ?? null,
      savingsBaselineLabel: tender.savingsBaselineLabel,
    },
    options,
    flags,
    openQuestions,
    pendingSuggestions,
    criteria: criteriaFixedStatus(
      scoring.criteria.map((c) => c.fixedOn),
      comparison.map((o) => o.receivedOn),
    ),
    approvers: users.filter((u) => u.canApprove).map((u) => u.name),
    proposal: proposal
      ? {
          optionId: proposal.optionId,
          optionLabel: proposal.optionLabel,
          reasons: proposal.reasons,
          proposedById: proposal.proposedBy,
          proposedByName: proposal.proposedByName,
          proposedAt: proposal.proposedAt.toISOString(),
        }
      : null,
  };
}

export type MemoApproval = {
  id: string;
  optionId: string;
  optionLabel: string;
  approvedByName: string;
  approvedAt: Date;
  comment: string;
  memoHash: string;
  snapshot: Memo;
};

export type MemoStatus = { kind: "not_approved" } | { kind: "approved" | "out_of_date"; approval: MemoApproval };

/** The memo, its hash and its approval state. Cached per request: the tender layout derives the status from it. */
export const getMemo = cache(async (tenderId: string): Promise<{ memo: Memo; hash: string; status: MemoStatus } | null> => {
  const inputs = await getMemoInputs(tenderId);
  if (!inputs) return null;
  const memo = buildMemo(inputs);
  const hash = memoHash(memo);
  const [latest] = await db.select().from(memoApprovals).where(eq(memoApprovals.tenderId, tenderId)).orderBy(desc(memoApprovals.approvedAt)).limit(1);
  if (!latest) return { memo, hash, status: { kind: "not_approved" } };
  const approval: MemoApproval = { ...latest, snapshot: latest.snapshot as Memo };
  return { memo, hash, status: { kind: latest.memoHash === hash ? "approved" : "out_of_date", approval } };
});

/** The tender status shown everywhere (tender list, tender header): derived from the memo's approval state. */
export async function getTenderStatusLabel(tenderId: string, stage: string): Promise<string> {
  if (stage === "draft" || stage === "open") return tenderStatusLabel(stage, { kind: "not_approved" });
  const memo = await getMemo(tenderId);
  const status = memo?.status ?? { kind: "not_approved" as const };
  return tenderStatusLabel(stage, status.kind === "not_approved" ? status : { kind: status.kind, optionLabel: status.approval.optionLabel });
}
