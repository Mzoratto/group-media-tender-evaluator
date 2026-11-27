import type Decimal from "decimal.js";

export function median(values: Decimal[]): Decimal {
  if (values.length === 0) throw new Error("median of an empty sample");
  const sorted = [...values].sort((a, b) => a.comparedTo(b));
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : sorted[mid - 1].plus(sorted[mid]).dividedBy(2);
}

export type Quartiles = { lower: Decimal; median: Decimal; upper: Decimal };

/**
 * Lower quartile, median and upper quartile (D52). Method: linear interpolation between closest ranks, as Excel
 * QUARTILE.INC and R type 7: sort the n values, take position h = (n − 1) × p (p = 0.25, 0.5, 0.75, counting from 0)
 * and interpolate between the values at floor(h) and floor(h) + 1. The middle value equals `median`.
 */
export function quartiles(values: Decimal[]): Quartiles {
  if (values.length === 0) throw new Error("quartiles of an empty sample");
  const sorted = [...values].sort((a, b) => a.comparedTo(b));
  const at = (p: number): Decimal => {
    const h = (sorted.length - 1) * p;
    const lo = Math.floor(h);
    const hi = Math.min(lo + 1, sorted.length - 1);
    return sorted[lo].plus(sorted[hi].minus(sorted[lo]).times(h - lo));
  };
  return { lower: at(0.25), median: at(0.5), upper: at(0.75) };
}

export type YearSample = { year: number; values: Decimal[] };

/** The values of the most recent year present (D18). */
export function latestYearSample(records: { year: number; value: Decimal }[]): YearSample | null {
  if (records.length === 0) return null;
  const year = Math.max(...records.map((r) => r.year));
  return { year, values: records.filter((r) => r.year === year).map((r) => r.value) };
}

export type MedianComparison =
  | { status: "ok"; median: Decimal; n: number; deltaPct: Decimal; direction: "above" | "below" | "at" }
  | { status: "insufficient_data"; n: number };

/** Difference to the sample median in % of the median, one decimal. Below `minSample` values: no percentage. */
export function compareToMedian(value: Decimal, sample: Decimal[], minSample = 3): MedianComparison {
  if (sample.length < minSample) return { status: "insufficient_data", n: sample.length };
  const m = median(sample);
  const deltaPct = value.minus(m).dividedBy(m).times(100).toDecimalPlaces(1);
  const direction = deltaPct.isZero() ? "at" : deltaPct.isPositive() ? "above" : "below";
  return { status: "ok", median: m, n: sample.length, deltaPct, direction };
}
