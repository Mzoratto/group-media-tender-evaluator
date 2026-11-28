import type { ShellCounts } from "@/db/queries/shell";
import { COUNTRY_CODES } from "@/domain/countries";
import { resolveCountryView } from "@/lib/country-view";

/**
 * The sidebar's "Contracts" badge follows the tracker's country filter (D40 semantics): on `/contracts` an explicit
 * `?country=XX` or `?country=all` wins (an unknown code shows all); elsewhere, or without the parameter, the acting
 * user's home country if they have one, else all countries.
 */
export function pickContractCount(
  counts: Pick<ShellCounts, "contracts" | "contractsByCountry">,
  pathname: string,
  countryParam: string | null,
  homeCountry: string | null,
): number {
  const param = pathname.startsWith("/contracts") ? (countryParam ?? undefined) : undefined;
  const { country } = resolveCountryView(param, homeCountry, COUNTRY_CODES);
  return country ? (counts.contractsByCountry[country] ?? 0) : counts.contracts;
}
