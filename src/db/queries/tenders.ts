import type Decimal from "decimal.js";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { agencies, offerFields, offers, tenderChannelSplits, tenderCountries, tenderFxRates, tenderReferenceCpms, tenders } from "@/db/schema";
import {
  CHANNELS,
  CURRENCIES,
  dec,
  type Channel,
  type CountryPlan,
  type Currency,
  type FxRate,
  type FxTable,
  type OfferCostInput,
} from "@/domain/calc";
import { countryOrder } from "@/domain/countries";
import { buildCountryTerms, buildGroupFees } from "@/domain/offer-terms";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `db` or a transaction: the benchmark feed reads cost inputs inside the review transaction. */
export type Reader = Pick<typeof db, "select">;

function asCurrency(value: string): Currency {
  if (!(CURRENCIES as readonly string[]).includes(value)) throw new Error(`Unsupported currency ${value}`);
  return value as Currency;
}

export type TenderSummary = {
  id: string;
  /** D49: stored fictional reference, `DEMO-<year>-<nn>`. */
  reference: string;
  title: string;
  type: string;
  category: string;
  status: string;
  isSample: boolean;
  countryCount: number;
  offerCount: number;
};

export async function listTenders(): Promise<TenderSummary[]> {
  const rows = await db
    .select({
      id: tenders.id,
      reference: tenders.reference,
      title: tenders.title,
      type: tenders.type,
      category: tenders.category,
      status: tenders.status,
      isSample: tenders.isSample,
      // Explicit aliases: drizzle renders columns unqualified inside sql``, which would bind to the inner table.
      countryCount: sql<number>`(select count(*)::int from tender_countries tc where tc.tender_id = "tenders"."id")`,
      offerCount: sql<number>`(select count(*)::int from offers o where o.tender_id = "tenders"."id")`,
    })
    .from(tenders)
    // The seed creates its tenders in one statement: the reference breaks the tie, so the main tender stays first.
    .orderBy(asc(tenders.isSample), asc(tenders.createdAt), asc(tenders.reference));
  return rows;
}

export type ReferenceCpmMeta = { sourceYear: number | null; sampleSize: number; overridden: boolean };

export type TenderHeader = {
  id: string;
  /** D49: stored fictional reference, `DEMO-<year>-<nn>`. */
  reference: string;
  title: string;
  type: string;
  category: string;
  status: string;
  isSample: boolean;
  contractMonths: number;
  requestedPaymentDays: number;
  maxNoticeDays: number;
  auditRightsRequired: boolean;
  savingsBaselineEur: Decimal | null;
  savingsBaselineLabel: string | null;
  scenarioLowPct: Decimal;
  scenarioHighPct: Decimal;
  coordinationCostEur: Decimal;
  nearTieTolerancePct: Decimal;
  scoreTolerancePoints: Decimal;
};

export type OfferCostRow = {
  offerId: string;
  agencyName: string;
  agencyScope: "group" | "local";
  homeCountry: string | null;
  receivedOn: string;
  extractionLabel: string;
  input: OfferCostInput;
};

export type TenderCostInputs = {
  tender: TenderHeader;
  /** Country codes in display order. */
  countries: string[];
  plans: Record<string, CountryPlan>;
  refMeta: Record<string, Record<Channel, ReferenceCpmMeta>>;
  fxRows: FxRate[];
  fx: FxTable;
  offers: OfferCostRow[];
};

/** Cached per request: the tender layout and its pages both need the header. */
export const getTenderHeader = cache((tenderId: string): Promise<TenderHeader | null> => readTenderHeader(db, tenderId));

export async function readTenderHeader(reader: Reader, tenderId: string): Promise<TenderHeader | null> {
  if (!UUID.test(tenderId)) return null;
  const [t] = await reader.select().from(tenders).where(eq(tenders.id, tenderId));
  if (!t) return null;
  return {
    id: t.id,
    reference: t.reference,
    title: t.title,
    type: t.type,
    category: t.category,
    status: t.status,
    isSample: t.isSample,
    contractMonths: t.contractMonths,
    requestedPaymentDays: t.requestedPaymentDays,
    maxNoticeDays: t.maxNoticeDays,
    auditRightsRequired: t.auditRightsRequired,
    savingsBaselineEur: t.savingsBaselineEur === null ? null : dec(t.savingsBaselineEur),
    savingsBaselineLabel: t.savingsBaselineLabel,
    scenarioLowPct: dec(t.scenarioLowPct),
    scenarioHighPct: dec(t.scenarioHighPct),
    coordinationCostEur: dec(t.coordinationCostEur),
    nearTieTolerancePct: dec(t.nearTieTolerancePct),
    scoreTolerancePoints: dec(t.scoreTolerancePoints),
  };
}

/** The tender's country codes in display order: the header's country switch (D40). Cached per request. */
export const getTenderCountries = cache(async (tenderId: string): Promise<string[]> => {
  if (!UUID.test(tenderId)) return [];
  const rows = await db.select({ code: tenderCountries.countryCode }).from(tenderCountries).where(eq(tenderCountries.tenderId, tenderId));
  return rows.map((r) => r.code).sort((a, b) => countryOrder(a) - countryOrder(b));
});

/** Everything the cost pages need for one tender. Null for an unknown or malformed id. Cached per request. */
export const getCostInputs = cache(async (tenderId: string): Promise<TenderCostInputs | null> => {
  const tender = await getTenderHeader(tenderId);
  return tender ? readCostInputs(db, tender) : null;
});

export async function readCostInputs(reader: Reader, tender: TenderHeader): Promise<TenderCostInputs> {
  const tenderId = tender.id;
  const [countryRows, splitRows, fxRowsRaw, refRows, offerRows] = await Promise.all([
    reader.select().from(tenderCountries).where(eq(tenderCountries.tenderId, tenderId)),
    reader.select().from(tenderChannelSplits).where(eq(tenderChannelSplits.tenderId, tenderId)),
    reader.select().from(tenderFxRates).where(eq(tenderFxRates.tenderId, tenderId)),
    reader.select().from(tenderReferenceCpms).where(eq(tenderReferenceCpms.tenderId, tenderId)),
    reader
      .select({
        offerId: offers.id,
        countries: offers.countries,
        receivedOn: offers.receivedOn,
        extractionLabel: offers.extractionLabel,
        agencyName: agencies.name,
        agencyScope: agencies.scope,
        homeCountry: agencies.homeCountry,
      })
      .from(offers)
      .innerJoin(agencies, eq(agencies.id, offers.agencyId))
      .where(eq(offers.tenderId, tenderId))
      .orderBy(asc(offers.receivedOn), asc(agencies.name)),
  ]);

  const fieldRows =
    offerRows.length === 0
      ? []
      : await reader
          .select({
            offerId: offerFields.offerId,
            countryCode: offerFields.countryCode,
            fieldKey: offerFields.fieldKey,
            value: offerFields.value,
            reviewStatus: offerFields.reviewStatus,
          })
          .from(offerFields)
          .where(inArray(offerFields.offerId, offerRows.map((o) => o.offerId)));

  const countries = countryRows.map((c) => c.countryCode).sort((a, b) => countryOrder(a) - countryOrder(b));
  const plans: Record<string, CountryPlan> = {};
  const refMeta: Record<string, Record<Channel, ReferenceCpmMeta>> = {};
  for (const c of countryRows) {
    const splitPct = {} as Record<Channel, Decimal>;
    const refCpm = {} as Record<Channel, Decimal | null>;
    const meta = {} as Record<Channel, ReferenceCpmMeta>;
    for (const channel of CHANNELS) {
      const split = splitRows.find((s) => s.countryCode === c.countryCode && s.channel === channel);
      splitPct[channel] = dec(split?.pct ?? "0");
      const ref = refRows.find((r) => r.countryCode === c.countryCode && r.channel === channel);
      const value = ref?.overrideCpmLocal ?? ref?.cpmLocal ?? null;
      refCpm[channel] = value === null ? null : dec(value);
      meta[channel] = { sourceYear: ref?.sourceYear ?? null, sampleSize: ref?.sampleSize ?? 0, overridden: ref?.overrideCpmLocal != null };
    }
    plans[c.countryCode] = {
      countryCode: c.countryCode,
      currency: asCurrency(c.currency),
      budget: dec(c.annualBudgetLocal),
      splitPct,
      refCpm,
    };
    refMeta[c.countryCode] = meta;
  }

  const fxRows: FxRate[] = fxRowsRaw
    .map((r) => ({ currency: asCurrency(r.currency), ratePerEur: dec(r.ratePerEur), date: r.rateDate, source: r.sourceLabel }))
    .sort((a, b) => CURRENCIES.indexOf(a.currency) - CURRENCIES.indexOf(b.currency));
  const fx: FxTable = Object.fromEntries(fxRows.map((r) => [r.currency, r]));

  return {
    tender,
    countries,
    plans,
    refMeta,
    fxRows,
    fx,
    offers: offerRows.map((o) => {
      const rows = fieldRows.filter((f) => f.offerId === o.offerId);
      const offerCountries = o.countries.filter((c) => plans[c]).sort((a, b) => countryOrder(a) - countryOrder(b));
      return {
        offerId: o.offerId,
        agencyName: o.agencyName,
        agencyScope: o.agencyScope === "local" ? "local" : "group",
        homeCountry: o.homeCountry,
        receivedOn: o.receivedOn,
        extractionLabel: o.extractionLabel,
        input: {
          countries: offerCountries,
          termsByCountry: Object.fromEntries(offerCountries.map((c) => [c, buildCountryTerms(rows, c, plans[c].currency)])),
          groupFees: buildGroupFees(rows),
        },
      };
    }),
  };
}
