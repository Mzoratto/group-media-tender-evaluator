import Decimal from "decimal.js";

/** Decimal configured for money maths: 40 significant digits, half-up rounding (display only). */
export const Dec = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/** Parses a decimal string (as stored in Postgres numeric) or copies a Decimal. Never takes a JS float. */
export function dec(value: string | Decimal): Decimal {
  return new Dec(value);
}

export const ZERO = dec("0");

export function sum(values: Decimal[]): Decimal {
  return values.reduce((acc, v) => acc.plus(v), ZERO);
}
