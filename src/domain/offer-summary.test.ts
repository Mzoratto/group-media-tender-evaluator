import { describe, expect, it } from "vitest";
import { countryHeadline, offerHeadline, type SummaryField } from "./offer-summary";

const field = (fieldKey: string, countryCode: string | null, value: unknown): SummaryField => ({ fieldKey, countryCode, value });
const marginal = { mode: "marginal", tiers: [{ upTo: "25000000", ratePct: "4.5" }, { upTo: null, ratePct: "3.0" }] };

describe("countryHeadline", () => {
  it("states the pricing model and its headline figure, with currency", () => {
    expect(countryHeadline([field("pricing_model", null, "commission"), field("commission", "CZ", marginal)], "CZ")).toBe(
      "Commission 4.50% first tier (marginal bands)",
    );
    expect(countryHeadline([field("pricing_model", null, "commission"), field("commission", "CZ", { mode: "single", tiers: [{ upTo: null, ratePct: "5" }] })], "CZ")).toBe(
      "Commission 5.00%",
    );
    expect(countryHeadline([field("pricing_model", null, "fixed_fee"), field("fixed_fee_annual", "PL", { amount: "600000", currency: "PLN", tiers: null })], "PL")).toBe(
      "Fixed fee 600,000.00 PLN a year",
    );
    expect(countryHeadline([field("pricing_model", null, "retainer"), field("retainer_monthly", "SK", { amount: "2500", currency: "EUR", tiers: null })], "SK")).toBe(
      "Retainer 2,500.00 EUR a month",
    );
  });

  it("says what is missing instead of guessing", () => {
    expect(countryHeadline([field("pricing_model", null, "commission"), field("commission", "CZ", null)], "CZ")).toBe("Commission: not stated");
    expect(countryHeadline([field("commission", "CZ", marginal)], "CZ")).toBe("Pricing model not stated · Commission 4.50% first tier (marginal bands)");
  });

  it("joins the parts of a mixed model", () => {
    const fields = [
      field("pricing_model", null, "mixed"),
      field("commission", "RO", { mode: "single", tiers: [{ upTo: null, ratePct: "2" }] }),
      field("fixed_fee_annual", "RO", { amount: "120000", currency: "RON", tiers: null }),
    ];
    expect(countryHeadline(fields, "RO")).toBe("Mixed: Commission 2.00% + Fixed fee 120,000.00 RON a year");
  });
});

describe("offerHeadline", () => {
  it("gives the shared headline when every country has the same terms", () => {
    const fields = [field("pricing_model", null, "commission"), field("commission", "CZ", marginal), field("commission", "SK", marginal)];
    expect(offerHeadline(fields, ["CZ", "SK"])).toBe("Commission 4.50% first tier (marginal bands) in both countries");
  });

  it("says the figure is set per country when the countries differ", () => {
    const fields = [
      field("pricing_model", null, "retainer"),
      field("retainer_monthly", "CZ", { amount: "230000", currency: "CZK", tiers: null }),
      field("retainer_monthly", "SK", { amount: "2500", currency: "EUR", tiers: null }),
    ];
    expect(offerHeadline(fields, ["CZ", "SK"])).toBe("Retainer, set per country in local currency (2 countries)");
  });

  it("is the country's own headline for a one-country offer", () => {
    expect(offerHeadline([field("pricing_model", null, "fixed_fee"), field("fixed_fee_annual", "PL", { amount: "600000", currency: "PLN", tiers: null })], ["PL"])).toBe(
      "Fixed fee 600,000.00 PLN a year",
    );
  });
});
