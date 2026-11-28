// The country view (slice 07b, D40): which country a tender page shows, read from `?country=`.

export type CountryView = {
  /** The country shown, or null for all countries. */
  country: string | null;
  /** The explicit choice to carry in links ("PL" or "all"); null when the view comes from the user's default. */
  param: string | null;
  /** Set when the URL asked for a country the tender does not cover. */
  note?: string;
};

/**
 * `?country=<code>` filters; `?country=all` is an explicit all-countries choice; no parameter means the acting
 * user's home country if the tender covers it, else all countries.
 */
export function resolveCountryView(raw: string | string[] | undefined, homeCountry: string | null, tenderCountries: readonly string[]): CountryView {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "all") return { country: null, param: "all" };
  if (value) {
    if (tenderCountries.includes(value)) return { country: value, param: value };
    return { country: null, param: null, note: `${value} is not a country of this tender: showing all countries.` };
  }
  return { country: homeCountry && tenderCountries.includes(homeCountry) ? homeCountry : null, param: null };
}

/** The same link with the view's explicit choice carried along; other parameters are kept. */
export function withCountry(href: string, param: string | null): string {
  if (!param) return href;
  const [path, query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  if (params.has("country")) params.set("country", param);
  else params.append("country", param);
  return `${path}?${params.toString()}`;
}

/**
 * An explicit country choice coming back from a form (a server action's bound argument, which the client could
 * alter): "all" or one of `codes`, else null. Only these ever reach a redirect URL.
 */
export function explicitCountryParam(raw: unknown, codes: readonly string[]): string | null {
  return raw === "all" || (typeof raw === "string" && codes.includes(raw)) ? raw : null;
}
