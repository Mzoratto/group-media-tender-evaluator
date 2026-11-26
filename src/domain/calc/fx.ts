import type Decimal from "decimal.js";
import { formatMoney, formatRate } from "./format";
import type { FxRate } from "./types";

export type EurConversion = { eur: Decimal; formula: string };

/** EUR amount = local amount / rate, where rate = local units per 1 EUR. */
export function toEur(amount: Decimal, fx: FxRate): EurConversion {
  if (!fx.ratePerEur.greaterThan(0)) {
    throw new Error(`FX rate for ${fx.currency} must be greater than 0`);
  }
  if (fx.currency === "EUR") {
    return { eur: amount, formula: `${formatMoney(amount, "EUR")} (no conversion)` };
  }
  const eur = amount.dividedBy(fx.ratePerEur);
  return {
    eur,
    formula: `${formatMoney(amount, fx.currency)} / ${formatRate(fx.ratePerEur)} ${fx.currency} per EUR = ${formatMoney(eur, "EUR")}`,
  };
}
