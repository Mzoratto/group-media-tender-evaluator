import type Decimal from "decimal.js";

export type RankedOption = { id: string; total: Decimal };

export type BestComparison =
  | { kind: "only"; bestId: string }
  | {
      /** "clear": the best is cheaper by at least the tolerance. "near_tie": effectively equal (D24). */
      kind: "clear" | "near_tie";
      bestId: string;
      nextId: string;
      diffEur: Decimal;
      /** (next − best) / best × 100. */
      diffPct: Decimal;
    };

/**
 * Compares the cheapest option with the next one. Below the tolerance (in %) the two are
 * effectively equal and no winner should be named. Identical totals are always a near-tie.
 */
export function compareBestToNext(options: RankedOption[], tolerancePct: Decimal): BestComparison | null {
  const sorted = [...options].sort((a, b) => a.total.comparedTo(b.total) || a.id.localeCompare(b.id));
  const [best, next] = sorted;
  if (!best) return null;
  if (!next) return { kind: "only", bestId: best.id };
  const diffEur = next.total.minus(best.total);
  const diffPct = best.total.isZero() ? diffEur.times(0) : diffEur.dividedBy(best.total).times(100);
  const nearTie = diffEur.isZero() || diffPct.lessThan(tolerancePct);
  return { kind: nearTie ? "near_tie" : "clear", bestId: best.id, nextId: next.id, diffEur, diffPct };
}
