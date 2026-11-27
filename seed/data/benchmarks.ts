import { CHANNELS, dec, type Channel } from "@/domain/calc";
import type { BenchmarkMetric } from "@/domain/benchmark";
import { countryCurrency, type CountryCode } from "@/domain/countries";
import { seedUuid, type SeedClock } from "../ids";

/**
 * Fictional latest-year CPMs (local currency) per country and channel. The seeded latest-year
 * records are designed so their median is exactly this value; it becomes the tender's reference CPM.
 */
export const SEED_REFERENCE_CPMS: Record<CountryCode, Record<Channel, string>> = {
  CZ: { tv: "100.00", online_video: "200.00", display: "50.00", paid_social: "75.00", ooh: "62.50" },
  SK: { tv: "3.60", online_video: "7.50", display: "1.80", paid_social: "2.80", ooh: "2.20" },
  PL: { tv: "16.34", online_video: "33.54", display: "8.17", paid_social: "12.47", ooh: "10.32" },
  RO: { tv: "13.00", online_video: "30.00", display: "7.00", paid_social: "11.00", ooh: "9.00" },
  HR: { tv: "3.40", online_video: "7.00", display: "1.70", paid_social: "2.70", ooh: "2.10" },
  ME: { tv: "2.20", online_video: "5.00", display: "1.20", paid_social: "2.00", ooh: "1.50" },
  LT: { tv: "3.20", online_video: "7.20", display: "1.70", paid_social: "2.60", ooh: "2.00" },
};

/** Fictional effective commission rates (% of media cost at the contracted volume) per country. */
const SEED_COMMISSION_PCT: Record<CountryCode, string> = { CZ: "3.40", SK: "3.80", PL: "3.60", RO: "4.20", HR: "3.80", ME: "4.60", LT: "3.80" };

/** Fictional agency fees as a share of the media cost they cover (%), per country and at group level (D39). */
const SEED_FEE_PCT: Record<CountryCode, string> = { CZ: "3.00", SK: "3.60", PL: "3.20", RO: "3.80", HR: "3.60", ME: "4.20", LT: "3.60" };
const SEED_GROUP_FEE_PCT = "2.80";

/** Fictional day rates by role. EUR roles are recorded in several euro countries and compared across them. */
const SEED_DAY_RATES: { role: string; currency: string; countries: CountryCode[]; rate: string }[] = [
  { role: "Account director", currency: "EUR", countries: ["SK", "HR", "LT"], rate: "1050" },
  { role: "Strategy lead", currency: "EUR", countries: ["SK", "HR", "LT"], rate: "1150" },
  { role: "Media planner", currency: "EUR", countries: ["SK", "HR", "LT"], rate: "620" },
  { role: "Media buyer", currency: "EUR", countries: ["SK", "HR", "LT"], rate: "560" },
  { role: "Data analyst", currency: "EUR", countries: ["SK", "HR", "LT"], rate: "720" },
  { role: "Media planner", currency: "PLN", countries: ["PL", "PL", "PL"], rate: "2500" },
  { role: "Media buyer", currency: "PLN", countries: ["PL", "PL", "PL"], rate: "2100" },
  { role: "Media planner", currency: "RON", countries: ["RO", "RO", "RO"], rate: "2900" },
  { role: "Media buyer", currency: "RON", countries: ["RO", "RO", "RO"], rate: "2400" },
];

export type SeedBenchmarkRecord = {
  id: string;
  metric: BenchmarkMetric;
  /** Null = group level. */
  countryCode: CountryCode | null;
  channel: Channel | null;
  role: string | null;
  year: number;
  value: string;
  currency: string | null;
  amount: string | null;
  headlinePct: string | null;
  rateBasis: "effective" | "headline" | null;
  kind: "quoted" | "contracted";
  sourceLabel: string;
  recordedOn: string;
};

// Three records per year: latest year at 95% / 100% / 105% of the reference, previous year at 92% / 96% / 100%.
const LATEST = [
  { factor: "0.95", kind: "quoted", daysAgo: 40 },
  { factor: "1.00", kind: "contracted", daysAgo: 75 },
  { factor: "1.05", kind: "quoted", daysAgo: 110 },
] as const;
const PREVIOUS = [
  { factor: "0.92", kind: "contracted", daysAgo: 400 },
  { factor: "0.96", kind: "quoted", daysAgo: 435 },
  { factor: "1.00", kind: "contracted", daysAgo: 470 },
] as const;

const NOUN: Record<BenchmarkMetric, string> = {
  cpm: "CPM",
  commission_pct: "effective commission rate",
  fee_pct: "fee share of media cost",
  day_rate: "day rate",
};

type Series = {
  idPrefix: string;
  metric: BenchmarkMetric;
  /** One country for every point, or one per point (day rates spread over euro countries); null = group level. */
  countries: (CountryCode | null)[];
  channel: Channel | null;
  role: string | null;
  currency: string | null;
  rateBasis: "effective" | null;
  reference: string;
  decimals: number;
};

function points(series: Series, clock: SeedClock): SeedBenchmarkRecord[] {
  return (
    [
      [clock.year, LATEST, "latest"],
      [clock.year - 1, PREVIOUS, "previous"],
    ] as const
  ).flatMap(([year, rows, which]) =>
    rows.map((row, i) => ({
      id: seedUuid(`${series.idPrefix}:${which}:${i}`),
      metric: series.metric,
      countryCode: series.countries[i % series.countries.length],
      channel: series.channel,
      role: series.role,
      year,
      value: dec(series.reference).times(row.factor).toFixed(series.decimals),
      currency: series.currency,
      amount: null,
      headlinePct: null,
      rateBasis: series.rateBasis,
      kind: row.kind,
      sourceLabel: `Seed: fictional ${row.kind} ${NOUN[series.metric]}`,
      recordedOn: clock.daysAgo(row.daysAgo),
    })),
  );
}

export function seedBenchmarkRecords(clock: SeedClock): SeedBenchmarkRecord[] {
  const countries = Object.keys(SEED_REFERENCE_CPMS) as CountryCode[];
  const series: Series[] = [
    ...countries.flatMap((country) =>
      CHANNELS.map((channel) => ({
        idPrefix: `benchmark:cpm:${country}:${channel}`,
        metric: "cpm" as const,
        countries: [country],
        channel,
        role: null,
        currency: countryCurrency(country),
        rateBasis: null,
        reference: SEED_REFERENCE_CPMS[country][channel],
        decimals: 2,
      })),
    ),
    ...countries.map((country) => ({
      idPrefix: `benchmark:commission:${country}`,
      metric: "commission_pct" as const,
      countries: [country],
      channel: null,
      role: null,
      currency: null,
      rateBasis: "effective" as const,
      reference: SEED_COMMISSION_PCT[country],
      decimals: 2,
    })),
    ...countries.map((country) => ({
      idPrefix: `benchmark:fee-share:${country}`,
      metric: "fee_pct" as const,
      countries: [country],
      channel: null,
      role: null,
      currency: null,
      rateBasis: null,
      reference: SEED_FEE_PCT[country],
      decimals: 2,
    })),
    {
      idPrefix: "benchmark:fee-share:group",
      metric: "fee_pct" as const,
      countries: [null],
      channel: null,
      role: null,
      currency: null,
      rateBasis: null,
      reference: SEED_GROUP_FEE_PCT,
      decimals: 2,
    },
    ...SEED_DAY_RATES.map((r) => ({
      idPrefix: `benchmark:day-rate:${r.currency}:${r.role}`,
      metric: "day_rate" as const,
      countries: r.countries,
      channel: null,
      role: r.role,
      currency: r.currency,
      rateBasis: null,
      reference: r.rate,
      decimals: 0,
    })),
  ];
  return [
    ...series.flatMap((s) => points(s, clock)),
    // Only two data points for this role: the app shows "insufficient data" instead of a median.
    ...[
      { value: "680", kind: "quoted", daysAgo: 60 },
      { value: "720", kind: "contracted", daysAgo: 95 },
    ].map((p, i) => ({
      id: seedUuid(`benchmark:day-rate:EUR:Programmatic specialist:latest:${i}`),
      metric: "day_rate" as const,
      countryCode: "ME" as const,
      channel: null,
      role: "Programmatic specialist",
      year: clock.year,
      value: p.value,
      currency: "EUR",
      amount: null,
      headlinePct: null,
      rateBasis: null,
      kind: p.kind as "quoted" | "contracted",
      sourceLabel: `Seed: fictional ${p.kind} day rate`,
      recordedOn: clock.daysAgo(p.daysAgo),
    })),
  ];
}
