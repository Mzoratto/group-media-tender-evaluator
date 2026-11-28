import { describe, expect, it } from "vitest";
import { explicitCountryParam, resolveCountryView, withCountry } from "./country-view";

const scope = ["CZ", "SK", "PL", "RO", "HR", "ME", "LT"];

describe("resolveCountryView (D40)", () => {
  it("filters on an explicit code in the tender's scope", () => {
    expect(resolveCountryView("PL", "RO", scope)).toEqual({ country: "PL", param: "PL" });
  });

  it("treats ?country=all as an explicit all-countries choice, even for a user with a home country", () => {
    expect(resolveCountryView("all", "PL", scope)).toEqual({ country: null, param: "all" });
  });

  it("without a parameter, opens in the user's home country, or all countries for group users", () => {
    expect(resolveCountryView(undefined, "PL", scope)).toEqual({ country: "PL", param: null });
    expect(resolveCountryView(undefined, null, scope)).toEqual({ country: null, param: null });
  });

  it("ignores a home country the tender does not cover", () => {
    expect(resolveCountryView(undefined, "RO", ["CZ"])).toEqual({ country: null, param: null });
  });

  it("falls back to all countries, with a note, for an unknown or out-of-scope code", () => {
    expect(resolveCountryView("XX", null, scope)).toEqual({ country: null, param: null, note: "XX is not a country of this tender: showing all countries." });
    expect(resolveCountryView("RO", null, ["CZ"])).toMatchObject({ country: null, note: "RO is not a country of this tender: showing all countries." });
  });
});

describe("explicitCountryParam", () => {
  it("lets only 'all' or a known country code through to a redirect", () => {
    const codes = ["CZ", "PL"];
    expect(explicitCountryParam("PL", codes)).toBe("PL");
    expect(explicitCountryParam("all", codes)).toBe("all");
    expect(explicitCountryParam("XX", codes)).toBeNull();
    expect(explicitCountryParam("PL&x=1", codes)).toBeNull();
    expect(explicitCountryParam(null, codes)).toBeNull();
    expect(explicitCountryParam(["PL"], codes)).toBeNull();
  });
});

describe("withCountry", () => {
  it("adds the country parameter and keeps the others", () => {
    expect(withCountry("/tenders/t/costs?scenario=low", "PL")).toBe("/tenders/t/costs?scenario=low&country=PL");
    expect(withCountry("/tenders/t", "all")).toBe("/tenders/t?country=all");
  });

  it("leaves the link alone when the view came from the user's default", () => {
    expect(withCountry("/tenders/t/offers", null)).toBe("/tenders/t/offers");
  });

  it("replaces an existing country parameter", () => {
    expect(withCountry("/tenders/t/offers?country=CZ&field=f", "PL")).toBe("/tenders/t/offers?country=PL&field=f");
  });
});
