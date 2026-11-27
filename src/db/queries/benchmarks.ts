import { eq, isNull, or } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { benchmarkRecords, offerFields, offers, tenders } from "@/db/schema";
import { getCostInputs } from "@/db/queries/tenders";
import { compareWithGroup, comparisonText, pointsFromField, type BenchmarkMetric, type StoredBenchmark } from "@/domain/benchmark";
import { dec, offerCosts, scenarioFactor, ZERO, type OfferCosts } from "@/domain/calc";
import { countryOrder } from "@/domain/countries";

export type BenchmarkRow = StoredBenchmark & {
  id: string;
  kind: "quoted" | "contracted";
  sourceLabel: string;
  recordedOn: string;
  /** The offer the record was read from; null for seed records. */
  source: { tenderId: string; offerId: string } | null;
};

/**
 * Every record of the group price database. Records fed from a sample tender's offer are left out here
 * as well as at the feed (D22, defence in depth). Cached per request.
 */
export const getBenchmarkRecords = cache(async (): Promise<BenchmarkRow[]> => {
  const rows = await db
    .select({ r: benchmarkRecords, offerId: offers.id, tenderId: offers.tenderId })
    .from(benchmarkRecords)
    .leftJoin(offerFields, eq(offerFields.id, benchmarkRecords.sourceOfferFieldId))
    .leftJoin(offers, eq(offers.id, offerFields.offerId))
    .leftJoin(tenders, eq(tenders.id, offers.tenderId))
    .where(or(isNull(benchmarkRecords.sourceOfferFieldId), eq(tenders.isSample, false)));
  return rows.map(({ r, offerId, tenderId }) => ({
    id: r.id,
    metric: r.metric as BenchmarkMetric,
    countryCode: r.countryCode,
    channel: r.channel,
    role: r.role,
    year: r.year,
    value: dec(r.value),
    currency: r.currency,
    amount: r.amount === null ? null : dec(r.amount),
    headlinePct: r.headlinePct === null ? null : dec(r.headlinePct),
    rateBasis: r.rateBasis === "effective" || r.rateBasis === "headline" ? r.rateBasis : null,
    kind: r.kind as BenchmarkRow["kind"],
    sourceLabel: r.sourceLabel,
    recordedOn: r.recordedOn,
    sourceOfferId: offerId,
    source: offerId && tenderId ? { tenderId, offerId } : null,
  }));
});

/** `country: "group"` selects group-level records (no country). */
export type BenchmarkFilters = { metric?: string; country?: string; channelOrRole?: string; year?: number; kind?: string };

/** The records matching the filters; an empty filter matches everything. Group-level records match no single country. */
export async function listBenchmarks(filters: BenchmarkFilters): Promise<BenchmarkRow[]> {
  const rows = await getBenchmarkRecords();
  return rows
    .filter(
      (r) =>
        (!filters.metric || r.metric === filters.metric) &&
        (!filters.country || r.countryCode === (filters.country === "group" ? null : filters.country)) &&
        (!filters.channelOrRole || r.channel === filters.channelOrRole || r.role === filters.channelOrRole) &&
        (!filters.year || r.year === filters.year) &&
        (!filters.kind || r.kind === filters.kind),
    )
    .sort(
      (a, b) =>
        a.metric.localeCompare(b.metric) ||
        countryOrder(a.countryCode ?? "") - countryOrder(b.countryCode ?? "") ||
        (a.channel ?? a.role ?? "").localeCompare(b.channel ?? b.role ?? "") ||
        b.year - a.year ||
        a.value.comparedTo(b.value),
    );
}

export type BenchmarkBadge = { text: string; tone: "above" | "below" | "at" | "insufficient" };

/**
 * For every priced field of this tender's offers: how its value sits against the group median. Keyed by field
 * id. Commission and fees are set against each offer's media cost at the expected scenario (D39).
 */
export async function getBenchmarkBadges(
  tenderId: string,
  offerList: { offerId: string; countries: string[]; receivedOn: string; fields: { id: string; fieldKey: string; countryCode: string | null; value: unknown }[] }[],
): Promise<Map<string, BenchmarkBadge[]>> {
  const [records, inputs] = await Promise.all([getBenchmarkRecords(), getCostInputs(tenderId)]);
  const costs = new Map<string, OfferCosts>(
    inputs ? inputs.offers.map((o) => [o.offerId, offerCosts(inputs.plans, inputs.fx, o.input, scenarioFactor(ZERO))]) : [],
  );
  const badges = new Map<string, BenchmarkBadge[]>();
  for (const offer of offerList) {
    for (const field of offer.fields) {
      const points = pointsFromField(field, offer, costs.get(offer.offerId) ?? null);
      if (points.length === 0) continue;
      badges.set(
        field.id,
        points.map((p) => {
          const c = compareWithGroup(p, records, offer.offerId);
          return { text: comparisonText(p, c), tone: c.status === "ok" ? c.direction : "insufficient" };
        }),
      );
    }
  }
  return badges;
}
