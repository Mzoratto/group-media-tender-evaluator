import { describe, expect, it } from "vitest";
import { scenarioFactor } from "./costs";
import { dec } from "./money";
import { cheapestFullCoverage, offerCosts } from "./tender";
import { agencyA, agencyB, czkRate, czPlan, ok, pending } from "./fixtures.test-util";
import type { CountryPlan, FxRate } from "./types";

const factor = scenarioFactor(dec("0"));
const eurRate: FxRate = { currency: "EUR", ratePerEur: dec("1"), date: "2026-11-26", source: "EUR" };
const plans: Record<string, CountryPlan> = {
  CZ: czPlan(),
  SK: czPlan({ countryCode: "SK", currency: "EUR", budget: dec("400000") }),
};
const fx = { CZK: czkRate, EUR: eurRate };

describe("offerCosts", () => {
  it("prices only the countries the offer covers", () => {
    const result = offerCosts(plans, fx, { countries: ["CZ"], termsByCountry: { CZ: agencyA }, groupFees: [] }, factor);
    expect(Object.keys(result.byCountry)).toEqual(["CZ"]);
    expect(result.group.totalEur?.toString()).toBe("391872");
    expect(result.excludedFromMix).toBe(false);
  });

  it("adds a group-level retainer once, converted to EUR, and excludes the offer from the per-country mix", () => {
    const groupB = { ...agencyB, feeScope: "group" as const };
    const result = offerCosts(
      plans,
      fx,
      {
        countries: ["CZ"],
        termsByCountry: { CZ: groupB },
        groupFees: [{ kind: "retainer_monthly", fee: ok({ amount: dec("250000"), currency: "CZK", tiers: null }) }],
      },
      factor,
    );
    // CZ media 9,030,000 CZK = 361,200 EUR; group retainer 250,000 × 12 = 3,000,000 CZK = 120,000 EUR.
    expect(result.group.groupLines[0].amount.toString()).toBe("120000");
    expect(result.group.groupLines[0].formula).toContain("250,000.00 CZK per month × 12");
    expect(result.group.totalEur?.toString()).toBe("481200");
    expect(result.excludedFromMix).toBe(true);
  });

  it("a pending group-level fee leaves the group total incomplete", () => {
    const groupB = { ...agencyB, feeScope: "group" as const };
    const result = offerCosts(
      plans,
      fx,
      { countries: ["CZ"], termsByCountry: { CZ: groupB }, groupFees: [{ kind: "retainer_monthly", fee: pending }] },
      factor,
    );
    expect(result.group.status).toBe("incomplete");
    expect(result.group.totalEur).toBeNull();
    expect(result.groupMissing).toContainEqual({ field: "retainer_monthly", reason: "pending_review" });
  });

  it("an offer country without a plan in the tender is reported, not ignored", () => {
    expect(() =>
      offerCosts(plans, fx, { countries: ["RO"], termsByCountry: {}, groupFees: [] }, factor),
    ).toThrow(/RO/);
  });
});

describe("cheapestFullCoverage", () => {
  const all = ["CZ", "SK", "PL"];

  it("picks the lowest complete total among offers that cover every country", () => {
    const id = cheapestFullCoverage(
      [
        { offerId: "a", countries: all, totalEur: dec("10379460.39") },
        { offerId: "b", countries: all, totalEur: dec("10325891.68") },
        { offerId: "local", countries: ["PL"], totalEur: dec("2839685") },
      ],
      all,
    );
    expect(id).toBe("b");
  });

  it("ignores offers whose total is incomplete", () => {
    expect(
      cheapestFullCoverage(
        [
          { offerId: "a", countries: all, totalEur: null },
          { offerId: "b", countries: all, totalEur: dec("5") },
        ],
        all,
      ),
    ).toBe("b");
  });

  it("is null when no offer covers every country with a complete total", () => {
    expect(cheapestFullCoverage([{ offerId: "local", countries: ["PL"], totalEur: dec("1") }], all)).toBeNull();
  });

  it("breaks a tie deterministically by offer id", () => {
    expect(
      cheapestFullCoverage(
        [
          { offerId: "z", countries: all, totalEur: dec("7") },
          { offerId: "m", countries: all, totalEur: dec("7") },
        ],
        all,
      ),
    ).toBe("m");
  });
});
