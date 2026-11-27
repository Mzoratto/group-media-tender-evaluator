import type { Currency } from "@/domain/calc";

export const COUNTRIES = [
  { code: "CZ", name: "Czech Republic", currency: "CZK" },
  { code: "SK", name: "Slovakia", currency: "EUR" },
  { code: "PL", name: "Poland", currency: "PLN" },
  { code: "RO", name: "Romania", currency: "RON" },
  { code: "HR", name: "Croatia", currency: "EUR" },
  { code: "ME", name: "Montenegro", currency: "EUR" },
  { code: "LT", name: "Lithuania", currency: "EUR" },
] as const satisfies readonly { code: string; name: string; currency: Currency }[];

export type CountryCode = (typeof COUNTRIES)[number]["code"];

export const COUNTRY_CODES = COUNTRIES.map((c) => c.code) as readonly CountryCode[];

/** Display order: the plan order above; unknown codes last. */
export function countryOrder(code: string): number {
  const i = (COUNTRY_CODES as readonly string[]).indexOf(code);
  return i === -1 ? COUNTRY_CODES.length : i;
}

export function countryName(code: string): string {
  return COUNTRIES.find((c) => c.code === code)?.name ?? code;
}

export function countryCurrency(code: string): Currency {
  const country = COUNTRIES.find((c) => c.code === code);
  if (!country) throw new Error(`Unknown country ${code}`);
  return country.currency;
}
