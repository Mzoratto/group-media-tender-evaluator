import { describe, expect, it } from "vitest";
import { sectionWeights, workLeft } from "./workspace";

const offer = (id: string, countries: string[], fields: { countryCode: string | null; reviewStatus: string }[]) => ({ offerId: id, countries, fields });

describe("workLeft", () => {
  const offers = [
    offer("a", ["CZ", "PL"], [
      { countryCode: null, reviewStatus: "pending" },
      { countryCode: "CZ", reviewStatus: "pending" },
      { countryCode: "PL", reviewStatus: "confirmed" },
    ]),
    offer("b", ["RO"], [{ countryCode: "RO", reviewStatus: "pending" }]),
  ];
  const flags = new Map([
    ["a", [{ countryCode: null }, { countryCode: "CZ" }]],
    ["b", [{ countryCode: "RO" }]],
  ]);
  const suggestions = new Map([
    ["a", 1],
    ["b", 2],
  ]);

  it("counts everything across the tender when no country is chosen", () => {
    expect(workLeft(offers, flags, suggestions, null)).toEqual({ fieldsToReview: 3, suggestionsWaiting: 3, flags: 3 });
  });

  it("in a country view counts only offers covering it, with that country's and whole-offer items", () => {
    expect(workLeft(offers, flags, suggestions, "PL")).toEqual({ fieldsToReview: 1, suggestionsWaiting: 1, flags: 1 });
    expect(workLeft(offers, flags, suggestions, "CZ")).toEqual({ fieldsToReview: 2, suggestionsWaiting: 1, flags: 2 });
    expect(workLeft(offers, flags, suggestions, "RO")).toEqual({ fieldsToReview: 1, suggestionsWaiting: 2, flags: 1 });
  });
});

describe("sectionWeights", () => {
  it("splits the weights into price, quality and the hand-scored commercial terms", () => {
    expect(
      sectionWeights([
        { kind: "commercial", method: "price_formula", weight: 40 },
        { kind: "commercial", method: "hand_scored", weight: 10 },
        { kind: "quality", method: "hand_scored", weight: 20 },
        { kind: "quality", method: "hand_scored", weight: 15 },
        { kind: "quality", method: "hand_scored", weight: 15 },
      ]),
    ).toEqual({ price: 40, quality: 50, terms: 10 });
  });
});
