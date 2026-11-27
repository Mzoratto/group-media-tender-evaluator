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

export type ScoreComparison =
  | { kind: "only"; bestId: string; withinTolerance: string[] }
  | {
      /** "clear": the best leads by at least the tolerance. "near_tie": effectively equal on score. */
      kind: "clear" | "near_tie";
      bestId: string;
      nextId: string;
      /** best − next, in score points. */
      diffPoints: Decimal;
      /** Every option within the tolerance of the best, best first. */
      withinTolerance: string[];
    };

/** Highest score against the next (score near-ties). Ids with equal scores are ordered by id. */
export function compareScores(options: { id: string; score: Decimal }[], tolerancePoints: Decimal): ScoreComparison | null {
  const sorted = [...options].sort((a, b) => b.score.comparedTo(a.score) || a.id.localeCompare(b.id));
  const [best, next] = sorted;
  if (!best) return null;
  const withinTolerance = sorted.filter((o) => best.score.minus(o.score).lessThan(tolerancePoints) || best.score.equals(o.score)).map((o) => o.id);
  if (!next) return { kind: "only", bestId: best.id, withinTolerance };
  const diffPoints = best.score.minus(next.score);
  const nearTie = diffPoints.isZero() || diffPoints.lessThan(tolerancePoints);
  return { kind: nearTie ? "near_tie" : "clear", bestId: best.id, nextId: next.id, diffPoints, withinTolerance };
}
