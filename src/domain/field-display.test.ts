import { describe, expect, it } from "vitest";
import { describeFieldValue } from "./field-display";

describe("describeFieldValue", () => {
  it("says 'not stated' for a missing value, never a zero", () => {
    expect(describeFieldValue("payment_days", null)).toBe("not stated");
    expect(describeFieldValue("cpm.tv", null)).toBe("not stated");
  });

  it("states marginal commission bands in words", () => {
    expect(
      describeFieldValue("commission", {
        mode: "marginal",
        tiers: [
          { upTo: "25000000", ratePct: "4.5" },
          { upTo: null, ratePct: "3.0" },
        ],
      }),
    ).toBe("4.5% up to 25,000,000.00, then 3.0% above (marginal bands)");
  });

  it("flags a tier mode that is not stated", () => {
    expect(describeFieldValue("commission", { mode: "not_stated", tiers: [{ upTo: "10", ratePct: "5" }, { upTo: null, ratePct: "4" }] })).toContain(
      "tier mode not stated",
    );
  });

  it("describes rebates, termination and ownership", () => {
    expect(describeFieldValue("rebate_pass_back", { policy: "retained", passBackPct: null })).toBe("Retained by the agency");
    expect(describeFieldValue("rebate_pass_back", { policy: "passed_back", passBackPct: "1" })).toBe("1.0% of media cost passed back");
    expect(describeFieldValue("termination", { noticeDays: 90, autoRenewal: true, autoRenewalTermMonths: 12 })).toBe(
      "90 days' notice; renews automatically for 12 months",
    );
    expect(describeFieldValue("ip_ownership", { creative: "unclear", data: "unclear" })).toBe("Creative: unclear · Data: unclear");
  });

  it("formats money with its currency and lists as lines", () => {
    expect(describeFieldValue("retainer_monthly", { amount: "230000", currency: "CZK", tiers: null })).toBe("230,000.00 CZK per month");
    expect(describeFieldValue("cpm.tv", { amount: "90.00", currency: "CZK" })).toBe("90.00 CZK");
    expect(describeFieldValue("proposed_team", ["Lead in Prague", "Buyer in Warsaw"])).toBe("Lead in Prague; Buyer in Warsaw");
  });
  it("spells out a fee's volume tiers", () => {
    expect(
      describeFieldValue("fixed_fee_annual", {
        amount: "500000",
        currency: "PLN",
        tiers: [
          { upToMedia: "10000000", amount: "500000" },
          { upToMedia: null, amount: "650000" },
        ],
      }),
    ).toBe("500,000.00 PLN up to 10,000,000.00 PLN media cost, 650,000.00 PLN above per year (volume tiers)");
  });
});
