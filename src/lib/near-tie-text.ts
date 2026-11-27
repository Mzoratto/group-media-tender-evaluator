import type Decimal from "decimal.js";
import { formatMoney, formatPct, formatScore } from "@/domain/calc";

/** "6,465.03 EUR (0.08%)": the percentage's base is named by the surrounding text. */
export function gapText(diffEur: Decimal, diffPct: Decimal): string {
  return `${formatMoney(diffEur, "EUR")} (${formatPct(diffPct, 2)})`;
}

/** Bases for cost percentages: award options against the cheapest single network; countries against their cheapest offer. */
export const BASE_NETWORK = "the cheapest single network";
export const BASE_COUNTRY = "the cheapest offer in this country";

/** D24 wording when the difference is below the tender's tolerance, with the percentage's base. */
export function effectivelyEqualText(diffPct: Decimal, base: string): string {
  return `Effectively equal (difference ${formatPct(diffPct, 2)} of ${base})`;
}

/** Score near-ties: "Effectively equal on score (difference 0.19 points)". */
export function effectivelyEqualOnScoreText(diffPoints: Decimal): string {
  return `Effectively equal on score (difference ${formatScore(diffPoints)} points)`;
}
