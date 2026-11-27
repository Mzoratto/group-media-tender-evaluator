import type Decimal from "decimal.js";
import { dec, sum, ZERO } from "./money";

// Evaluation scores (slice 05, README "Formulas"). Pure: no database, no rounding (formatters round).

const FIVE = dec("5");

/** `5 × lowest complete total / this total`, on the expected scenario. */
export function commercialScore(total: Decimal, lowestComplete: Decimal): Decimal {
  return FIVE.times(lowestComplete).dividedBy(total);
}

export type PriceScore = { score: Decimal | null; totalEur: Decimal | null; lowestEur: Decimal | null };

/** Price score per offer in one country. Incomplete totals get no score and do not set the lowest. */
export function priceScores(totals: { offerId: string; totalEur: Decimal | null }[]): Map<string, PriceScore> {
  const complete = totals.flatMap((t) => (t.totalEur ? [t.totalEur] : []));
  const lowest = complete.length === 0 ? null : complete.reduce((a, b) => (b.lessThan(a) ? b : a));
  return new Map(
    totals.map((t) => [
      t.offerId,
      { score: t.totalEur && lowest ? commercialScore(t.totalEur, lowest) : null, totalEur: t.totalEur, lowestEur: lowest },
    ]),
  );
}

export type Aggregate = { mean: Decimal; spread: number; n: number };

/** Mean, spread (max − min) and number of scorers; null when nobody has scored. */
export function aggregateScores(scores: number[]): Aggregate | null {
  if (scores.length === 0) return null;
  return {
    mean: sum(scores.map((s) => dec(String(s)))).dividedBy(scores.length),
    spread: Math.max(...scores) - Math.min(...scores),
    n: scores.length,
  };
}

/** `Σ weight × score / 5` (0–100). Null with the missing criteria named when any score is missing. */
export function weightedScore(parts: { criterion: string; weight: number; score: Decimal | null }[]): {
  value: Decimal | null;
  missing: string[];
} {
  const missing = parts.filter((p) => p.score === null).map((p) => p.criterion);
  if (missing.length > 0) return { value: null, missing };
  return { value: sum(parts.map((p) => dec(String(p.weight)).times(p.score ?? ZERO).dividedBy(FIVE))), missing: [] };
}

/** Budget-weighted average of country scores in a scenario. Null when any country lacks a score. */
export function scenarioScore(perCountry: { countryCode: string; weighted: Decimal | null; budgetEur: Decimal }[]): Decimal | null {
  if (perCountry.length === 0 || perCountry.some((c) => c.weighted === null)) return null;
  const budget = sum(perCountry.map((c) => c.budgetEur));
  if (budget.isZero()) return null;
  return sum(perCountry.map((c) => (c.weighted ?? ZERO).times(c.budgetEur))).dividedBy(budget);
}
