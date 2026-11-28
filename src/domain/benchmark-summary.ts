import type Decimal from "decimal.js";
import { latestYearSample, median, quartiles } from "@/domain/calc";
import { countryOrder } from "@/domain/countries";
import { BENCHMARK_METRICS, roleKey, type BenchmarkMetric, type StoredBenchmark } from "./benchmark";
import { statedRole } from "./benchmark-filters";

// Rate benchmarks page (D52): one row per like-for-like group, with the same scopes as the median comparisons
// (D37): CPM by country, channel and currency; fee shares by country (group level apart); day rates by role and
// currency, across countries; commission across the group. Latest year only (D18).

export type BenchmarkGroup = {
  metric: BenchmarkMetric;
  /** Null when the group spans countries (commission, day rates) or is group level (group fees). */
  countryCode: string | null;
  channel: string | null;
  role: string | null;
  currency: string | null;
  year: number;
  n: number;
} & (
  | { status: "quartiles"; lower: Decimal; median: Decimal; upper: Decimal }
  | { status: "median"; median: Decimal }
  | { status: "insufficient" }
);

function keyOf(r: StoredBenchmark): { key: string; countryCode: string | null; channel: string | null; role: string | null; currency: string | null } {
  switch (r.metric) {
    case "cpm":
      return { key: `cpm|${r.countryCode}|${r.channel}|${r.currency}`, countryCode: r.countryCode, channel: r.channel, role: null, currency: r.currency };
    case "fee_pct":
      return { key: `fee_pct|${r.countryCode ?? "group"}`, countryCode: r.countryCode, channel: null, role: null, currency: null };
    case "day_rate":
      return { key: `day_rate|${roleKey(r.role)}|${r.currency}`, countryCode: null, channel: null, role: (r.role ?? "").trim(), currency: r.currency };
    case "commission_pct":
      return { key: "commission_pct", countryCode: null, channel: null, role: null, currency: null };
  }
}

/** Groups records like with like and gives quartiles from five records, the median only from three, nothing below. */
export function summariseBenchmarks(records: StoredBenchmark[]): BenchmarkGroup[] {
  const groups = new Map<string, { meta: ReturnType<typeof keyOf>; metric: BenchmarkMetric; records: StoredBenchmark[] }>();
  for (const r of records) {
    const meta = keyOf(r);
    const g = groups.get(meta.key) ?? { meta, metric: r.metric, records: [] };
    g.records.push(r);
    groups.set(meta.key, g);
  }
  const out: BenchmarkGroup[] = [];
  for (const { meta, metric, records: rs } of groups.values()) {
    const sample = latestYearSample(rs);
    if (!sample) continue;
    // A day-rate group shows the role as most of its records state it.
    const role = metric === "day_rate" ? statedRole(rs.map((r) => r.role ?? "")) : meta.role;
    const head = { metric, countryCode: meta.countryCode, channel: meta.channel, role, currency: meta.currency, year: sample.year, n: sample.values.length };
    if (sample.values.length >= 5) out.push({ ...head, status: "quartiles", ...quartiles(sample.values) });
    else if (sample.values.length >= 3) out.push({ ...head, status: "median", median: median(sample.values) });
    else out.push({ ...head, status: "insufficient" });
  }
  return out.sort(
    (a, b) =>
      BENCHMARK_METRICS.indexOf(a.metric) - BENCHMARK_METRICS.indexOf(b.metric) ||
      countryOrder(a.countryCode ?? "") - countryOrder(b.countryCode ?? "") ||
      (a.channel ?? a.role ?? "").localeCompare(b.channel ?? b.role ?? "") ||
      (a.currency ?? "").localeCompare(b.currency ?? ""),
  );
}
