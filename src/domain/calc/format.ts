import type Decimal from "decimal.js";
import { Dec } from "./money";

// The only place numbers are rounded: for display and formula strings. Values stay unrounded.

export function formatDecimal(value: Decimal, decimals: number): string {
  const fixed = new Dec(value).toFixed(decimals);
  const negative = fixed.startsWith("-");
  const [int, frac] = (negative ? fixed.slice(1) : fixed).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${grouped}${frac === undefined ? "" : `.${frac}`}`;
}

export function formatMoney(value: Decimal, currency: string): string {
  return `${formatDecimal(value, 2)} ${currency}`;
}

/** Value already in percent units (4.5 means 4.5%). */
export function formatPct(value: Decimal, decimals = 1): string {
  return `${formatDecimal(value, decimals)}%`;
}

export function formatScore(value: Decimal): string {
  return formatDecimal(value, 2);
}

/** FX rates: as entered, at least 2 and at most 6 decimals. */
export function formatRate(value: Decimal): string {
  const six = formatDecimal(value, 6);
  return six.replace(/0{1,4}$/, "");
}

export function formatCount(value: Decimal): string {
  return formatDecimal(value, 0);
}
