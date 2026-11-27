// Evaluation workspace (DS2): what is left to do, and how the weights split into the matrix's sections.

export type WorkLeft = { fieldsToReview: number; suggestionsWaiting: number; flags: number };

/**
 * Open work for the tender, or in a country view for the offers covering that country: that country's items and the
 * whole-offer ones (country null), never another country's (D41).
 */
export function workLeft(
  offers: { offerId: string; countries: string[]; fields: { countryCode: string | null; reviewStatus: string }[] }[],
  flagsByOffer: Map<string, { countryCode: string | null }[]>,
  suggestionsByOffer: Map<string, number>,
  country: string | null,
): WorkLeft {
  const here = (code: string | null) => country === null || code === null || code === country;
  const shown = offers.filter((o) => country === null || o.countries.includes(country));
  return {
    fieldsToReview: shown.reduce((n, o) => n + o.fields.filter((f) => f.reviewStatus === "pending" && here(f.countryCode)).length, 0),
    suggestionsWaiting: shown.reduce((n, o) => n + (suggestionsByOffer.get(o.offerId) ?? 0), 0),
    flags: shown.reduce((n, o) => n + (flagsByOffer.get(o.offerId) ?? []).filter((f) => here(f.countryCode)).length, 0),
  };
}

/** Price (the formula), quality (hand-scored quality criteria) and terms (hand-scored commercial criteria). */
export function sectionWeights(criteria: { kind: "commercial" | "quality"; method: "price_formula" | "hand_scored"; weight: number }[]): {
  price: number;
  quality: number;
  terms: number;
} {
  const total = (pick: (c: (typeof criteria)[number]) => boolean) => criteria.filter(pick).reduce((n, c) => n + c.weight, 0);
  return {
    price: total((c) => c.method === "price_formula"),
    quality: total((c) => c.kind === "quality"),
    terms: total((c) => c.kind === "commercial" && c.method === "hand_scored"),
  };
}
