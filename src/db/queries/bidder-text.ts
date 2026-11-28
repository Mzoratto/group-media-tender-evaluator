import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  agencies,
  criteria,
  negotiationRevisions,
  offerDocuments,
  offerFields,
  offers,
  tenderChannelSplits,
  tenderCountries,
  tenderFxRates,
  tenderReferenceCpms,
  tenders,
} from "@/db/schema";
import type { TextContext } from "@/domain/bidder-text";

/** Anything with `select`: the db or a transaction. */
type Reader = Pick<typeof db, "select">;

/**
 * Everything the bidder-text check (D62) needs for one tender: every bidder's field values as extracted, as they
 * stand and as revised, its quotes and document text; the tender's own figures and texts.
 */
export async function readBidderTextContext(reader: Reader, tenderId: string): Promise<TextContext> {
  const [tender] = await reader.select().from(tenders).where(eq(tenders.id, tenderId));
  if (!tender) return { bidders: [], tenderFigures: [], tenderTexts: [] };
  const offerRows = await reader
    .select({ offerId: offers.id, agencyName: agencies.name })
    .from(offers)
    .innerJoin(agencies, eq(agencies.id, offers.agencyId))
    .where(eq(offers.tenderId, tenderId));
  const offerIds = offerRows.map((o) => o.offerId);
  const none = offerIds.length === 0;
  const [fields, docs, revisions, countries, splits, fx, cpms, crit] = await Promise.all([
    none ? [] : reader.select().from(offerFields).where(inArray(offerFields.offerId, offerIds)),
    none ? [] : reader.select({ offerId: offerDocuments.offerId, textBlocks: offerDocuments.textBlocks }).from(offerDocuments).where(inArray(offerDocuments.offerId, offerIds)),
    none
      ? []
      : reader
          .select({ offerFieldId: negotiationRevisions.offerFieldId, oldValue: negotiationRevisions.oldValue, newValue: negotiationRevisions.newValue })
          .from(negotiationRevisions)
          .innerJoin(offerFields, eq(offerFields.id, negotiationRevisions.offerFieldId))
          .where(inArray(offerFields.offerId, offerIds)),
    reader.select({ budget: tenderCountries.annualBudgetLocal }).from(tenderCountries).where(eq(tenderCountries.tenderId, tenderId)),
    reader.select({ pct: tenderChannelSplits.pct }).from(tenderChannelSplits).where(eq(tenderChannelSplits.tenderId, tenderId)),
    reader.select({ rate: tenderFxRates.ratePerEur }).from(tenderFxRates).where(eq(tenderFxRates.tenderId, tenderId)),
    reader.select({ cpm: tenderReferenceCpms.cpmLocal, override: tenderReferenceCpms.overrideCpmLocal }).from(tenderReferenceCpms).where(eq(tenderReferenceCpms.tenderId, tenderId)),
    reader.select({ name: criteria.name, description: criteria.description, weight: criteria.weight }).from(criteria).where(eq(criteria.tenderId, tenderId)),
  ]);

  const revisedValues = new Map<string, unknown[]>();
  for (const r of revisions) revisedValues.set(r.offerFieldId, [...(revisedValues.get(r.offerFieldId) ?? []), r.oldValue, r.newValue]);

  const bidders = offerRows.map((o) => ({
    offerId: o.offerId,
    agencyName: o.agencyName,
    fields: fields
      .filter((f) => f.offerId === o.offerId)
      .map((f) => ({ fieldKey: f.fieldKey, countryCode: f.countryCode, values: [f.value, f.extractedValue, ...(revisedValues.get(f.id) ?? [])], sourceQuote: f.sourceQuote })),
    documentText: docs.filter((d) => d.offerId === o.offerId).flatMap((d) => (d.textBlocks as { text: string }[]).map((b) => b.text)),
  }));

  const terms = [
    tender.contractMonths,
    tender.requestedPaymentDays,
    tender.maxNoticeDays,
    tender.savingsBaselineEur,
    tender.scenarioLowPct,
    tender.scenarioHighPct,
    tender.coordinationCostEur,
    tender.nearTieTolerancePct,
    tender.scoreTolerancePoints,
  ];
  const tenderFigures = [
    ...terms,
    ...countries.map((c) => c.budget),
    ...splits.map((s) => s.pct),
    ...fx.map((r) => r.rate),
    ...cpms.flatMap((c) => [c.cpm, c.override]),
    ...crit.map((c) => c.weight),
  ]
    .filter((v) => v !== null && v !== undefined)
    .map(String);
  const tenderTexts = [tender.title, tender.briefMarkdown ?? "", ...crit.flatMap((c) => [c.name, c.description])].filter((t) => t.length > 0);
  return { bidders, tenderFigures, tenderTexts };
}

export const getBidderTextContext = (tenderId: string) => readBidderTextContext(db, tenderId);
