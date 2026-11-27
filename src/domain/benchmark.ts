import type Decimal from "decimal.js";
import { CHANNEL_LABELS, compareToMedian, dec, latestYearSample, type Channel, type MedianComparison } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { isFieldKey, parseFieldValue } from "@/domain/offer-fields";

// The group price database (slice 07): which offer fields feed it, and how a value is compared with it.

export const BENCHMARK_METRICS = ["cpm", "commission_pct", "fee_annual", "day_rate"] as const;
export type BenchmarkMetric = (typeof BENCHMARK_METRICS)[number];

export const METRIC_LABELS: Record<BenchmarkMetric, string> = {
  cpm: "CPM",
  commission_pct: "Commission level (%)",
  fee_annual: "Annual fee",
  day_rate: "Day rate",
};

export type BenchmarkPoint = {
  metric: BenchmarkMetric;
  /** Null = a group-wide rate card (no single country). */
  countryCode: string | null;
  channel: string | null;
  role: string | null;
  year: number;
  value: Decimal;
  /** Null for commission %, which has no currency. */
  currency: string | null;
  /** How the value was derived from the offer field, when not taken as stated. */
  basis: string | null;
};

/** A stored record; `sourceOfferId` is set when an offer field fed it, null for seed records. */
export type StoredBenchmark = Omit<BenchmarkPoint, "basis"> & { sourceOfferId: string | null };

/**
 * The benchmark points an offer field contributes: CPMs per country and channel; commission level as the
 * first-tier rate (what the first euro costs); fixed fees, and monthly retainers × 12, as annual fees; one day
 * rate per rate-card role. Other fields are not prices and contribute nothing.
 */
export function pointsFromField(
  field: { fieldKey: string; countryCode: string | null; value: unknown },
  offer: { countries: string[]; receivedOn: string },
): BenchmarkPoint[] {
  if (field.value === null || !isFieldKey(field.fieldKey)) return [];
  const year = Number(offer.receivedOn.slice(0, 4));
  const base = { countryCode: field.countryCode, channel: null, role: null, year, basis: null };
  const key = field.fieldKey;
  if (key.startsWith("cpm.")) {
    const v = parseFieldValue(key as `cpm.${Channel}`, field.value);
    return [{ ...base, metric: "cpm", channel: key.slice(4), value: dec(v.amount), currency: v.currency }];
  }
  switch (key) {
    case "commission": {
      const v = parseFieldValue(key, field.value);
      return [{ ...base, metric: "commission_pct", value: dec(v.tiers[0].ratePct), currency: null, basis: v.tiers.length > 1 ? "first-tier rate" : null }];
    }
    case "fixed_fee_annual": {
      const v = parseFieldValue(key, field.value);
      return [{ ...base, metric: "fee_annual", value: dec(v.amount), currency: v.currency }];
    }
    case "retainer_monthly": {
      const v = parseFieldValue(key, field.value);
      return [{ ...base, metric: "fee_annual", value: dec(v.amount).times(12), currency: v.currency, basis: "monthly retainer × 12" }];
    }
    case "rate_card": {
      const v = parseFieldValue(key, field.value);
      // A local agency's rate card belongs to its one country; a network's is group-wide.
      const countryCode = field.countryCode ?? (offer.countries.length === 1 ? offer.countries[0] : null);
      return v.map((r) => ({ ...base, countryCode, metric: "day_rate", role: r.role.trim(), value: dec(r.dayRate), currency: r.currency }));
    }
    default:
      return [];
  }
}

const sameRole = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/**
 * Like with like (D18): CPMs by country, channel and local currency; annual fees by country and currency;
 * day rates by role and currency, across countries; commission levels across the whole group.
 */
export function inScope(point: Omit<BenchmarkPoint, "basis">, record: Omit<BenchmarkPoint, "basis">): boolean {
  if (point.metric !== record.metric) return false;
  switch (point.metric) {
    case "cpm":
      return record.countryCode === point.countryCode && record.channel === point.channel && record.currency === point.currency;
    case "fee_annual":
      return record.countryCode === point.countryCode && record.currency === point.currency;
    case "day_rate":
      return sameRole(record.role, point.role) && record.currency === point.currency;
    case "commission_pct":
      return true;
  }
}

export type GroupComparison = MedianComparison & { year: number | null };

/**
 * The point against the latest year of its like-for-like records. Every record of the offer being compared
 * is left out, so an offer quoting one rate in seven countries does not pull its own median.
 */
export function compareWithGroup(point: BenchmarkPoint, records: StoredBenchmark[], ownOfferId: string): GroupComparison {
  const sample = latestYearSample(records.filter((r) => r.sourceOfferId !== ownOfferId && inScope(point, r)));
  if (!sample) return { status: "insufficient_data", n: 0, year: null };
  return { ...compareToMedian(point.value, sample.values), year: sample.year };
}

function subject(p: BenchmarkPoint): string {
  switch (p.metric) {
    case "cpm":
      // Mid-sentence: "online video", "out-of-home", but "TV" stays an acronym.
      return `CPM for ${p.channel === "tv" ? "TV" : (CHANNEL_LABELS[p.channel as Channel] ?? p.channel ?? "").toLowerCase()} in ${countryName(p.countryCode ?? "")}`;
    case "commission_pct":
      return p.basis ? `commission, ${p.basis}` : "commission";
    case "fee_annual":
      return `annual fee${p.basis ? ` (${p.basis})` : ""} in ${countryName(p.countryCode ?? "")}`;
    case "day_rate":
      return `day rate for ${p.role} (${p.currency})`;
  }
}

/** "12.1% above the group median CPM for online video in Poland (n = 6, 2026)", or "…: insufficient data (n = 2)". */
export function comparisonText(point: BenchmarkPoint, c: GroupComparison): string {
  if (c.status === "insufficient_data") {
    const s = subject(point);
    return `Group median ${s}: insufficient data (n = ${c.n})`;
  }
  const tail = `the group median ${subject(point)} (n = ${c.n}, ${c.year})`;
  return c.direction === "at" ? `At ${tail}` : `${c.deltaPct.abs().toFixed(1)}% ${c.direction} ${tail}`;
}
