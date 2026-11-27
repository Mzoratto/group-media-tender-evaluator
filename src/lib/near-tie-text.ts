import type Decimal from "decimal.js";
import { formatMoney, formatPct, formatScore } from "@/domain/calc";

/** "6,465.03 EUR (0.08%)" */
export function gapText(diffEur: Decimal, diffPct: Decimal): string {
  return `${formatMoney(diffEur, "EUR")} (${formatPct(diffPct, 2)})`;
}

/** D24 wording when the difference is below the tender's tolerance. */
export function effectivelyEqualText(diffPct: Decimal): string {
  return `Effectively equal (difference ${formatPct(diffPct, 2)})`;
}

/** Score near-ties: "Effectively equal on score (difference 0.19 points)". */
export function effectivelyEqualOnScoreText(diffPoints: Decimal): string {
  return `Effectively equal on score (difference ${formatScore(diffPoints)} points)`;
}
