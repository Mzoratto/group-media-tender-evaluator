import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { db } from "@/db";
import { criteria, offerFields, offers, scores, tenderChannelSplits, tenderCountries, tenderFxRates, tenderReferenceCpms, tenders } from "@/db/schema";
import { CHANNELS, type Channel, type Currency } from "@/domain/calc";
import { COUNTRY_CODES, countryCurrency, countryOrder, type CountryCode } from "@/domain/countries";
import type { CriterionInput, TenderCategory, TenderInput, TenderType } from "@/domain/tender-input";
import { nextReference } from "@/domain/tender-input";

// The tender setup (slice 08) in the form's shape: to prefill the setup page and to fill the draft brief.

export type TenderSetup = TenderInput & {
  id: string;
  isSample: boolean;
  /** The day the tender was created: the reference CPM snapshot counts records dated before it (D3). */
  createdOn: string;
  /** Countries in scope where an offer has fields: removing one asks for confirmation. */
  countriesWithOfferFields: string[];
  /** Criteria people have scored: they cannot be removed. */
  scoredCriterionIds: string[];
  brief: { markdown: string | null; generatedAt: Date | null; edited: boolean };
};

export async function getTenderSetup(tenderId: string): Promise<TenderSetup | null> {
  if (!/^[0-9a-f-]{36}$/i.test(tenderId)) return null;
  const [t] = await db.select().from(tenders).where(eq(tenders.id, tenderId));
  if (!t) return null;
  const [countryRows, splitRows, fxRows, criteriaRows, fieldCountries, scored] = await Promise.all([
    db.select().from(tenderCountries).where(eq(tenderCountries.tenderId, tenderId)),
    db.select().from(tenderChannelSplits).where(eq(tenderChannelSplits.tenderId, tenderId)),
    db.select().from(tenderFxRates).where(eq(tenderFxRates.tenderId, tenderId)),
    db.select().from(criteria).where(eq(criteria.tenderId, tenderId)).orderBy(asc(criteria.sort)),
    db
      .selectDistinct({ code: offerFields.countryCode })
      .from(offerFields)
      .innerJoin(offers, eq(offers.id, offerFields.offerId))
      .where(and(eq(offers.tenderId, tenderId), isNotNull(offerFields.countryCode))),
    db.selectDistinct({ id: scores.criterionId }).from(scores).innerJoin(criteria, eq(criteria.id, scores.criterionId)).where(eq(criteria.tenderId, tenderId)),
  ]);
  const countries = countryRows
    .map((c) => ({
      code: c.countryCode as CountryCode,
      currency: c.currency as Currency,
      budget: c.annualBudgetLocal,
      split: Object.fromEntries(
        CHANNELS.map((ch) => [ch, splitRows.find((s) => s.countryCode === c.countryCode && s.channel === ch)?.pct ?? "0.00"]),
      ) as Record<Channel, string>,
    }))
    .sort((a, b) => countryOrder(a.code) - countryOrder(b.code));
  return {
    id: t.id,
    isSample: t.isSample,
    createdOn: t.createdAt.toISOString().slice(0, 10),
    reference: t.reference,
    title: t.title,
    type: t.type as TenderType,
    category: t.category as TenderCategory,
    contractMonths: t.contractMonths,
    requestedPaymentDays: t.requestedPaymentDays,
    maxNoticeDays: t.maxNoticeDays,
    auditRightsRequired: t.auditRightsRequired,
    savingsBaselineEur: t.savingsBaselineEur ?? "0.00",
    savingsBaselineLabel: t.savingsBaselineLabel ?? "",
    criteriaFixedOn: criteriaRows[0]?.fixedOn ?? t.createdAt.toISOString().slice(0, 10),
    countries,
    fx: fxRows
      .filter((r) => r.currency !== "EUR")
      .map((r) => ({ currency: r.currency as Currency, ratePerEur: r.ratePerEur, rateDate: r.rateDate, sourceLabel: r.sourceLabel })),
    criteria: criteriaRows.map(
      (c): CriterionInput => ({
        id: c.id,
        name: c.name,
        description: c.description,
        kind: c.kind as CriterionInput["kind"],
        method: c.method as CriterionInput["method"],
        weight: c.weight,
      }),
    ),
    countriesWithOfferFields: fieldCountries.flatMap((r) => (r.code ? [r.code] : [])),
    scoredCriterionIds: scored.map((r) => r.id),
    brief: { markdown: t.briefMarkdown, generatedAt: t.briefGeneratedAt, edited: t.briefEdited },
  };
}

/** For a new tender: the next free reference, and the latest real tender's rates as suggestions the buyer saves. */
export async function getNewTenderDefaults(year: number): Promise<{ reference: string; fx: Partial<Record<Currency, { rate: string; date: string; source: string }>> }> {
  const all = await db.select({ id: tenders.id, reference: tenders.reference, isSample: tenders.isSample }).from(tenders).orderBy(desc(tenders.createdAt));
  const latest = all.find((t) => !t.isSample);
  const rows = latest ? await db.select().from(tenderFxRates).where(eq(tenderFxRates.tenderId, latest.id)) : [];
  const currencies = new Set(COUNTRY_CODES.map(countryCurrency));
  return {
    reference: nextReference(
      all.map((t) => t.reference),
      year,
    ),
    fx: Object.fromEntries(
      rows.filter((r) => r.currency !== "EUR" && currencies.has(r.currency as Currency)).map((r) => [r.currency, { rate: r.ratePerEur, date: r.rateDate, source: r.sourceLabel }]),
    ),
  };
}

/** Country and channel pairs without a reference CPM (insufficient benchmark, no buyer entry yet): they stay incomplete. */
export async function getMissingReferenceCpms(tenderId: string): Promise<{ country: string; channel: string; n: number }[]> {
  return db
    .select({ country: tenderReferenceCpms.countryCode, channel: tenderReferenceCpms.channel, n: tenderReferenceCpms.sampleSize })
    .from(tenderReferenceCpms)
    .where(and(eq(tenderReferenceCpms.tenderId, tenderId), isNull(tenderReferenceCpms.cpmLocal), isNull(tenderReferenceCpms.overrideCpmLocal)));
}
