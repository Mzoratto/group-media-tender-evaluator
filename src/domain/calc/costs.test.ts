import { describe, expect, it } from "vitest";
import { commissionAmount, countryCost, feeAmount, groupCost, scenarioFactor } from "./costs";
import { dec } from "./money";
import { agencyA, agencyB, cpms, czkRate, czPlan, notStated, ok, pending, terms } from "./fixtures.test-util";
import type { CommissionTerms, CompleteCountryCost, CountryCost, IncompleteCountryCost } from "./types";

const expected = scenarioFactor(dec("0"));
const low = scenarioFactor(dec("-20"));
const high = scenarioFactor(dec("20"));

function complete(cost: CountryCost): CompleteCountryCost {
  if (cost.status !== "complete") throw new Error(`expected complete, got ${JSON.stringify(cost.missing)}`);
  return cost;
}
function incomplete(cost: CountryCost): IncompleteCountryCost {
  if (cost.status !== "incomplete") throw new Error("expected incomplete");
  return cost;
}

const tiers = [
  { upTo: dec("1000"), ratePct: dec("10") },
  { upTo: null, ratePct: dec("5") },
];

describe("scenarioFactor", () => {
  it("turns an adjustment percentage into a multiplier", () => {
    expect(low.toString()).toBe("0.8");
    expect(expected.toString()).toBe("1");
    expect(high.toString()).toBe("1.2");
  });
});

describe("commissionAmount", () => {
  it("single rate applies to the whole media cost", () => {
    const c: CommissionTerms = { mode: "single", tiers: [{ upTo: null, ratePct: dec("4.5") }] };
    expect(commissionAmount(dec("2000"), c)?.toString()).toBe("90");
  });

  it("marginal tiers: each rate applies only to the part of media cost inside its band", () => {
    const c: CommissionTerms = { mode: "marginal", tiers };
    expect(commissionAmount(dec("800"), c)?.toString()).toBe("80");
    expect(commissionAmount(dec("1000"), c)?.toString()).toBe("100");
    expect(commissionAmount(dec("1500"), c)?.toString()).toBe("125");
  });

  it("whole-volume tiers: the rate of the band the total falls in applies to all of it", () => {
    const c: CommissionTerms = { mode: "whole_volume", tiers };
    expect(commissionAmount(dec("800"), c)?.toString()).toBe("80");
    expect(commissionAmount(dec("1000"), c)?.toString()).toBe("100");
    expect(commissionAmount(dec("1500"), c)?.toString()).toBe("75");
  });

  it("tier mode not stated gives no amount", () => {
    expect(commissionAmount(dec("1500"), { mode: "not_stated", tiers })).toBeNull();
  });
});

describe("feeAmount", () => {
  it("is the stated amount when the offer states no tiers", () => {
    expect(feeAmount({ amount: dec("600000"), currency: "PLN", tiers: null }, dec("1")).toString()).toBe("600000");
  });

  it("picks the tier the media cost falls in when the offer states fee tiers", () => {
    const fee = {
      amount: dec("500000"),
      currency: "PLN" as const,
      tiers: [
        { upToMedia: dec("10000000"), amount: dec("500000") },
        { upToMedia: null, amount: dec("650000") },
      ],
    };
    expect(feeAmount(fee, dec("9000000")).toString()).toBe("500000");
    expect(feeAmount(fee, dec("10000000")).toString()).toBe("500000");
    expect(feeAmount(fee, dec("12000000")).toString()).toBe("650000");
  });
});

describe("countryCost: remuneration models", () => {
  it("retainer is monthly × 12 and does not scale with the scenario", () => {
    for (const factor of [low, expected, high]) {
      expect(complete(countryCost(czPlan(), agencyB, factor, czkRate)).remuneration?.toString()).toBe("720000");
    }
  });

  it("fixed fee stays constant across scenarios", () => {
    const fixed = terms({
      pricingModel: ok("fixed_fee"),
      cpms: cpms({ tv: "200", online_video: "250", display: "100" }),
      fixedFeeAnnual: ok({ amount: dec("400000"), currency: "CZK", tiers: null }),
      rebate: ok({ policy: "none", passBackPct: null }),
    });
    expect(complete(countryCost(czPlan(), fixed, low, czkRate)).remuneration?.toString()).toBe("400000");
    expect(complete(countryCost(czPlan(), fixed, high, czkRate)).remuneration?.toString()).toBe("400000");
    // Quoted CPMs equal the reference CPMs, so media cost equals the scaled budget.
    expect(complete(countryCost(czPlan(), fixed, high, czkRate)).totalLocal.toString()).toBe("12400000");
  });

  it("mixed sums the stated components (commission + fixed fee)", () => {
    const mixed = terms({
      pricingModel: ok("mixed"),
      cpms: cpms({ tv: "200", online_video: "250", display: "100" }),
      commission: ok({ mode: "single", tiers: [{ upTo: null, ratePct: dec("2") }] }),
      fixedFeeAnnual: ok({ amount: dec("100000"), currency: "CZK", tiers: null }),
      rebate: ok({ policy: "none", passBackPct: null }),
    });
    const cost = complete(countryCost(czPlan(), mixed, expected, czkRate));
    expect(cost.remuneration?.toString()).toBe("300000");
    expect(cost.totalLocal.toString()).toBe("10300000");
  });

  it("mixed with a pending component is incomplete", () => {
    const mixed = terms({
      pricingModel: ok("mixed"),
      cpms: cpms({ tv: "200", online_video: "250", display: "100" }),
      commission: ok({ mode: "single", tiers: [{ upTo: null, ratePct: dec("2") }] }),
      fixedFeeAnnual: pending,
      rebate: ok({ policy: "none", passBackPct: null }),
    });
    expect(incomplete(countryCost(czPlan(), mixed, expected, czkRate)).missing).toContainEqual({
      field: "fixed_fee_annual",
      reason: "pending_review",
    });
  });

  it("tier mode not stated makes the country incomplete until the buyer chooses", () => {
    const t = terms({
      ...agencyA,
      commission: ok({ mode: "not_stated", tiers }),
    });
    expect(incomplete(countryCost(czPlan(), t, expected, czkRate)).missing).toContainEqual({
      field: "commission",
      reason: "tier_mode_not_stated",
    });
  });
});

describe("countryCost: rebates", () => {
  it("subtracts a rebate passed back at a stated percentage of media cost", () => {
    expect(complete(countryCost(czPlan(), agencyA, expected, czkRate)).rebatePassedBack.toString()).toBe("94200");
  });

  it("never subtracts retained or undisclosed rebates, and notes them", () => {
    for (const policy of ["retained", "undisclosed"] as const) {
      const t = terms({ ...agencyA, rebate: ok({ policy, passBackPct: null }) });
      const cost = complete(countryCost(czPlan(), t, expected, czkRate));
      expect(cost.rebatePassedBack.toString()).toBe("0");
      expect(cost.totalLocal.toString()).toBe("9891000");
      expect(cost.notes.map((n) => n.kind)).toContain(`rebate_${policy}`);
    }
  });

  it("does not subtract a pass-back whose amount is not quantified", () => {
    const t = terms({ ...agencyA, rebate: ok({ policy: "passed_back", passBackPct: null }) });
    const cost = complete(countryCost(czPlan(), t, expected, czkRate));
    expect(cost.rebatePassedBack.toString()).toBe("0");
    expect(cost.notes.map((n) => n.kind)).toContain("rebate_not_quantified");
  });

  it("a pending rebate field makes the total incomplete, because confirming it may change the total", () => {
    const t = terms({ ...agencyA, rebate: pending });
    expect(incomplete(countryCost(czPlan(), t, expected, czkRate)).missing).toContainEqual({
      field: "rebate_pass_back",
      reason: "pending_review",
    });
  });
});

describe("countryCost: incomplete offers", () => {
  it("a missing CPM for a channel with budget makes the country incomplete, never zero", () => {
    const t = terms({ ...agencyA, cpms: cpms({ tv: "180", online_video: "260" }) });
    const cost = incomplete(countryCost(czPlan(), t, expected, czkRate));
    expect(cost.missing).toContainEqual({ field: "cpm.display", reason: "not_stated" });
    expect("totalLocal" in cost).toBe(false);
  });

  it("a channel with a 0% split needs no CPM", () => {
    // agencyA quotes no paid social or out-of-home CPM; both have a 0% split.
    expect(countryCost(czPlan(), agencyA, expected, czkRate).status).toBe("complete");
  });

  it("a CPM awaiting buyer confirmation does not count", () => {
    const t = terms({ ...agencyA, cpms: { ...agencyA.cpms, tv: pending } });
    expect(incomplete(countryCost(czPlan(), t, expected, czkRate)).missing).toContainEqual({
      field: "cpm.tv",
      reason: "pending_review",
    });
  });

  it("a missing reference CPM for a channel with budget makes the country incomplete", () => {
    const plan = czPlan({ refCpm: { tv: null, online_video: dec("250"), display: dec("100"), paid_social: null, ooh: null } });
    expect(incomplete(countryCost(plan, agencyA, expected, czkRate)).missing).toContainEqual({
      field: "reference_cpm.tv",
      reason: "reference_cpm_missing",
    });
  });

  it("a fee in another currency than the country's is incomplete, not converted silently", () => {
    const t = terms({ ...agencyB, retainerMonthly: ok({ amount: dec("2400"), currency: "EUR", tiers: null }) });
    expect(incomplete(countryCost(czPlan(), t, expected, czkRate)).missing).toContainEqual({
      field: "retainer_monthly",
      reason: "currency_mismatch",
    });
  });

  it("pricing model not stated is incomplete", () => {
    const t = terms({ ...agencyA, pricingModel: notStated });
    expect(incomplete(countryCost(czPlan(), t, expected, czkRate)).missing).toContainEqual({
      field: "pricing_model",
      reason: "not_stated",
    });
  });
});

describe("group-level fee", () => {
  const groupRetainer = terms({ ...agencyB, feeScope: "group" });

  it("keeps the fee out of the country total and says so", () => {
    const cost = complete(countryCost(czPlan(), groupRetainer, expected, czkRate));
    expect(cost.remunerationAtGroupLevel).toBe(true);
    expect(cost.remuneration).toBeNull();
    expect(cost.totalLocal.toString()).toBe("9030000");
    expect(cost.notes.map((n) => n.kind)).toContain("group_level_fee");
  });

  it("adds the group fee once to the group total", () => {
    const cz = countryCost(czPlan(), groupRetainer, expected, czkRate);
    const group = groupCost([cz, cz], [{ key: "group_fee", label: "Group retainer", amount: dec("50000"), currency: "EUR", formula: "" }]);
    expect(group.status).toBe("complete");
    expect(group.totalEur?.toString()).toBe(String(361200 * 2 + 50000));
  });
});

describe("groupCost", () => {
  it("sums complete countries in EUR", () => {
    const a = countryCost(czPlan(), agencyA, expected, czkRate);
    const b = countryCost(czPlan(), agencyB, expected, czkRate);
    const group = groupCost([a, b], []);
    expect(group.totalEur?.toString()).toBe("781872");
    expect(group.completeCount).toBe(2);
  });

  it("is incomplete when any country is incomplete, and reports the partial sum separately", () => {
    const a = countryCost(czPlan(), agencyA, expected, czkRate);
    const broken = countryCost(czPlan(), terms({ ...agencyA, cpms: cpms({}) }), expected, czkRate);
    const group = groupCost([a, broken], []);
    expect(group.status).toBe("incomplete");
    expect(group.totalEur).toBeNull();
    expect(group.partialEur.toString()).toBe("391872");
    expect(group.completeCount).toBe(1);
    expect(group.countryCount).toBe(2);
  });
});
