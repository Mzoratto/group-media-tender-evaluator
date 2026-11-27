import type Decimal from "decimal.js";
import { dec, sum, ZERO } from "./money";

// How an award option's score depends on the price weight (slice 06). Pure.
// When the price weight moves to w and the other weights are scaled proportionally, every option's score
// is linear in w: S(w) = w/100 × priceOnly + (1 − w/100) × qualityOnly, where priceOnly is the score the
// option would get with price weighted 100 and qualityOnly the score with price weighted 0.

const HUNDRED = dec("100");

export type ScoreComponents = { priceOnly: Decimal; qualityOnly: Decimal };

/** Budget-weighted price-only and quality-only scores (0–100) of an option. Null when any score is missing. */
export function optionScoreComponents(
  perCountry: { budgetEur: Decimal; price: Decimal | null; hand: { weight: number; score: Decimal | null }[] }[],
): ScoreComponents | null {
  if (perCountry.length === 0) return null;
  const budget = sum(perCountry.map((c) => c.budgetEur));
  if (budget.isZero()) return null;
  let price = ZERO;
  let quality = ZERO;
  for (const c of perCountry) {
    if (c.price === null || c.hand.some((h) => h.score === null)) return null;
    const handWeight = c.hand.reduce((n, h) => n + h.weight, 0);
    const q = handWeight === 0 ? ZERO : sum(c.hand.map((h) => dec(String(h.weight)).times(h.score ?? ZERO))).dividedBy(handWeight).times(20);
    price = price.plus(c.price.times(20).times(c.budgetEur));
    quality = quality.plus(q.times(c.budgetEur));
  }
  return { priceOnly: price.dividedBy(budget), qualityOnly: quality.dividedBy(budget) };
}

export function scoreAtPriceWeight(c: ScoreComponents, weightPct: Decimal): Decimal {
  const w = weightPct.dividedBy(HUNDRED);
  return w.times(c.priceOnly).plus(dec("1").minus(w).times(c.qualityOnly));
}

export type Sensitivity = {
  leaderAtCurrent: string;
  /** Price-weight ranges [from, to] in % and the option ranked first there; one segment = the weight never changes the leader. */
  segments: { from: Decimal; to: Decimal; leaderId: string }[];
};

function leaderAt(options: (ScoreComponents & { id: string })[], w: Decimal): string {
  return [...options].sort((a, b) => scoreAtPriceWeight(b, w).comparedTo(scoreAtPriceWeight(a, w)) || a.id.localeCompare(b.id))[0].id;
}

/** Which option ranks first at every price weight from 0 to 100 %. */
export function priceWeightSensitivity(options: (ScoreComponents & { id: string })[], currentWeightPct: Decimal): Sensitivity {
  if (options.length === 0) throw new Error("No options to compare");
  // Breakpoints: 0, 100 and every weight where two options score the same.
  const points = [ZERO, HUNDRED];
  for (let i = 0; i < options.length; i++) {
    for (let j = i + 1; j < options.length; j++) {
      const a = options[i];
      const b = options[j];
      const slope = a.priceOnly.minus(a.qualityOnly).minus(b.priceOnly.minus(b.qualityOnly));
      if (slope.isZero()) continue;
      const w = b.qualityOnly.minus(a.qualityOnly).dividedBy(slope).times(HUNDRED);
      if (w.greaterThan(0) && w.lessThan(100)) points.push(w);
    }
  }
  const sorted = points.sort((a, b) => a.comparedTo(b)).filter((p, i, all) => i === 0 || !p.equals(all[i - 1]));
  const segments: Sensitivity["segments"] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const leaderId = leaderAt(options, sorted[i].plus(sorted[i + 1]).dividedBy(2));
    const last = segments.at(-1);
    if (last && last.leaderId === leaderId) last.to = sorted[i + 1];
    else segments.push({ from: sorted[i], to: sorted[i + 1], leaderId });
  }
  return { leaderAtCurrent: leaderAt(options, currentWeightPct), segments };
}

/** Score points a cost gap of `gapPct` % costs at the given price weight: weight × (1 − 100 / (100 + gap)). */
export function pointsForCostGap(gapPct: Decimal, priceWeight: number): Decimal {
  return dec(String(priceWeight)).times(dec("1").minus(HUNDRED.dividedBy(HUNDRED.plus(gapPct))));
}
