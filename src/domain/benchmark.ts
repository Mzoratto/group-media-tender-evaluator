import type Decimal from "decimal.js";
import {
  CHANNEL_LABELS,
  compareToMedian,
  dec,
  formatMoney,
  formatPct,
  latestYearSample,
  sum,
  toEur,
  type Channel,
  type CountryCost,
  type MedianComparison,
  type OfferCosts,
} from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { isFieldKey, parseFieldValue } from "@/domain/offer-fields";

// The group price database (slice 07, D37, D39): which offer fields feed it, and how a value is compared with it.

export const BENCHMARK_METRICS = ["cpm", "commission_pct", "fee_pct", "day_rate"] as const;
export type BenchmarkMetric = (typeof BENCHMARK_METRICS)[number];

export const METRIC_LABELS: Record<BenchmarkMetric, string> = {
  cpm: "CPM",
  commission_pct: "Commission (% of media cost)",
  fee_pct: "Fee (% of media cost)",
  day_rate: "Day rate",
};

export type BenchmarkPoint = {
  metric: BenchmarkMetric;
  /** Null = group level: a fee quoted once for the group, or a network's rate card. */
  countryCode: string | null;
  channel: string | null;
  role: string | null;
  year: number;
  /** CPM or day rate in `currency`; commission and fees in % of media cost. */
  value: Decimal;
  currency: string | null;
  /** fee_pct: the annual fee itself, in `currency`. */
  amount: Decimal | null;
  /** commission_pct: the first-tier (headline) rate the offer states. */
  headlinePct: Decimal | null;
  /** commission_pct: `value` is the effective rate at the expected volume, or (without one) the headline rate. */
  rateBasis: "effective" | "headline" | null;
};

/** A stored record; `sourceOfferId` is set when an offer field fed it, null for seed records. */
export type StoredBenchmark = BenchmarkPoint & { sourceOfferId: string | null };

const HUNDRED = dec("100");
const share = (part: Decimal, whole: Decimal): Decimal => part.dividedBy(whole).times(HUNDRED).toDecimalPlaces(4);

/** Media cost of one country on the reference plan; null when a CPM or reference CPM is missing. */
function mediaCostOf(cost: CountryCost | undefined): Decimal | null {
  if (!cost) return null;
  if (cost.status === "complete") return cost.mediaCost;
  if (cost.missing.some((m) => m.field.startsWith("cpm.") || m.field.startsWith("reference_cpm."))) return null;
  return sum(cost.lines.filter((l) => l.key.startsWith("media.")).map((l) => l.amount));
}

/** Group media cost in EUR; null unless every country is complete. */
function groupMediaEur(costs: OfferCosts): Decimal | null {
  const countries = Object.values(costs.byCountry);
  if (countries.length === 0 || countries.some((c) => c.status !== "complete")) return null;
  return sum(countries.map((c) => (c.status === "complete" ? toEur(c.mediaCost, c.fx).eur : dec("0"))));
}

/**
 * The benchmark points an offer field contributes. `costs` is the offer's cost on the reference plan at the
 * expected scenario: commission is benchmarked as the effective rate there (commission ÷ media cost), fees
 * as a share of the media cost they cover (D39). Without costs, commission falls back to its headline rate
 * and fees give nothing. CPMs and day rates are taken as stated; other fields are not prices.
 */
export function pointsFromField(
  field: { fieldKey: string; countryCode: string | null; value: unknown },
  offer: { countries: string[]; receivedOn: string },
  costs: OfferCosts | null,
): BenchmarkPoint[] {
  if (field.value === null || !isFieldKey(field.fieldKey)) return [];
  const year = Number(offer.receivedOn.slice(0, 4));
  const base = { countryCode: field.countryCode, channel: null, role: null, year, amount: null, headlinePct: null, rateBasis: null };
  const key = field.fieldKey;
  const country = field.countryCode === null ? undefined : costs?.byCountry[field.countryCode];
  if (key.startsWith("cpm.")) {
    const v = parseFieldValue(key as `cpm.${Channel}`, field.value);
    return [{ ...base, metric: "cpm", channel: key.slice(4), value: dec(v.amount), currency: v.currency }];
  }
  switch (key) {
    case "commission": {
      const v = parseFieldValue(key, field.value);
      const first = [...v.tiers].sort((a, b) => (a.upTo === null ? 1 : b.upTo === null ? -1 : dec(a.upTo).comparedTo(dec(b.upTo))))[0];
      const headline = dec(first.ratePct);
      const media = mediaCostOf(country);
      const line = country?.lines.find((l) => l.key === "commission");
      const effective = line && media && media.greaterThan(0) ? share(line.amount, media) : null;
      return [
        { ...base, metric: "commission_pct", value: effective ?? headline, currency: null, headlinePct: headline, rateBasis: effective ? "effective" : "headline" },
      ];
    }
    case "fixed_fee_annual":
    case "retainer_monthly": {
      if (!costs) return [];
      if (field.countryCode === null) {
        const v = parseFieldValue(key, field.value);
        const line = costs.group.groupLines.find((l) => l.key === `group.${key}`);
        const media = groupMediaEur(costs);
        if (!line || !media || media.isZero()) return [];
        // The amount as quoted (a year of it) when it has no tiers; otherwise the EUR amount the tiers give.
        const stated = v.tiers ? null : dec(v.amount).times(key === "retainer_monthly" ? 12 : 1);
        return [
          { ...base, metric: "fee_pct", value: share(line.amount, media), amount: stated ?? line.amount, currency: stated ? v.currency : "EUR" },
        ];
      }
      const media = mediaCostOf(country);
      const line = country?.lines.find((l) => l.key === key);
      if (!line || !media || media.isZero()) return [];
      return [{ ...base, metric: "fee_pct", value: share(line.amount, media), amount: line.amount, currency: line.currency }];
    }
    case "rate_card": {
      const v = parseFieldValue(key, field.value);
      // A local agency's rate card belongs to its one country; a network's is group-wide.
      const countryCode = field.countryCode ?? (offer.countries.length === 1 ? offer.countries[0] : null);
      return v.map((r) => ({ ...base, countryCode, metric: "day_rate" as const, role: r.role.trim(), value: dec(r.dayRate), currency: r.currency }));
    }
    default:
      return [];
  }
}

/** A role as compared and grouped: the same role however it is capitalised or spaced ("Media planner", "media planner "). */
export const roleKey = (role: string | null): string => (role ?? "").trim().toLowerCase();
const sameRole = (a: string | null, b: string | null) => roleKey(a) === roleKey(b);

/**
 * Like with like (D18, D37): CPMs by country, channel and local currency; fee shares by country, and group-level
 * fee shares with each other; day rates by role and currency, across countries; commission rates across the group.
 */
export function inScope(point: BenchmarkPoint, record: BenchmarkPoint): boolean {
  if (point.metric !== record.metric) return false;
  switch (point.metric) {
    case "cpm":
      return record.countryCode === point.countryCode && record.channel === point.channel && record.currency === point.currency;
    case "fee_pct":
      return record.countryCode === point.countryCode;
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
      return "commission rate";
    case "fee_pct":
      return p.countryCode ? `fee share in ${countryName(p.countryCode)}` : "group-level fee share";
    case "day_rate":
      return `day rate for ${p.role} (${p.currency})`;
  }
}

const pct = (v: Decimal) => formatPct(v, 2);

/** What the offer's value is, for metrics where the badge must say it: commission basis, fee share and amount. */
export function pointValueText(p: BenchmarkPoint): string | null {
  if (p.metric === "commission_pct") {
    if (p.rateBasis !== "effective") return `Headline rate ${pct(p.value)} (no effective rate at expected volume)`;
    const differs = p.headlinePct !== null && !p.headlinePct.toDecimalPlaces(2).equals(p.value.toDecimalPlaces(2));
    return `Effective rate ${pct(p.value)} at expected volume${differs && p.headlinePct ? ` (headline ${pct(p.headlinePct)})` : ""}`;
  }
  if (p.metric === "fee_pct") {
    const amount = p.amount && p.currency ? ` (${formatMoney(p.amount, p.currency)} a year)` : "";
    return p.countryCode ? `Fee ${pct(p.value)} of media cost${amount}` : `Group level: fee ${pct(p.value)} of group media cost${amount}`;
  }
  return null;
}

/**
 * "12.1% above the group median CPM for online video in Poland (n = 6, 2026)", or "…: insufficient data (n = 2)".
 * Commission and fee badges lead with the offer's own value ("Effective rate 3.87% at expected volume (headline 4.50%): …").
 */
export function comparisonText(point: BenchmarkPoint, c: GroupComparison): string {
  const prefix = pointValueText(point);
  const verdict =
    c.status === "insufficient_data"
      ? `group median ${subject(point)}: insufficient data (n = ${c.n})`
      : c.direction === "at"
        ? `at the group median ${subject(point)} (n = ${c.n}, ${c.year})`
        : `${c.deltaPct.abs().toFixed(1)}% ${c.direction} the group median ${subject(point)} (n = ${c.n}, ${c.year})`;
  return prefix ? `${prefix}: ${verdict}` : verdict.charAt(0).toUpperCase() + verdict.slice(1);
}
