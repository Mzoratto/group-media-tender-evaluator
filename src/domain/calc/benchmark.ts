import type Decimal from "decimal.js";

export function median(values: Decimal[]): Decimal {
  if (values.length === 0) throw new Error("median of an empty sample");
  const sorted = [...values].sort((a, b) => a.comparedTo(b));
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : sorted[mid - 1].plus(sorted[mid]).dividedBy(2);
}

export type YearSample = { year: number; values: Decimal[] };

/** The values of the most recent year present (D18). */
export function latestYearSample(records: { year: number; value: Decimal }[]): YearSample | null {
  if (records.length === 0) return null;
  const year = Math.max(...records.map((r) => r.year));
  return { year, values: records.filter((r) => r.year === year).map((r) => r.value) };
}
