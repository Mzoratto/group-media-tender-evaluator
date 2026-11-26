import { describe, expect, it } from "vitest";
import { countryCost, referencePlan, scenarioFactor } from "./costs";
import { dec } from "./money";
import { agencyA, agencyB, czkRate, czPlan } from "./fixtures.test-util";
import type { CompleteCountryCost, CountryCost } from "./types";

// The worked example from docs/plans/tender-evaluator/README.md, checked number by number.

const expected = scenarioFactor(dec("0"));
const low = scenarioFactor(dec("-20"));
const high = scenarioFactor(dec("20"));

function complete(cost: CountryCost): CompleteCountryCost {
  if (cost.status !== "complete") throw new Error(`expected complete, got ${JSON.stringify(cost.missing)}`);
  return cost;
}

describe("worked example (CZ, 10,000,000 CZK)", () => {
  it("builds the reference plan: impressions = budget × split / reference CPM × 1000", () => {
    const rows = referencePlan(czPlan(), expected);
    const byChannel = Object.fromEntries(rows.map((r) => [r.channel, r.impressions?.toString()]));
    expect(byChannel).toEqual({
      tv: "25000000",
      online_video: "12000000",
      display: "20000000",
      paid_social: "0",
      ooh: "0",
    });
  });

  it("agency A: media 9,420,000 + commission 471,000 − rebate 94,200 = 9,796,800 CZK = 391,872 EUR", () => {
    const cost = complete(countryCost(czPlan(), agencyA, expected, czkRate));
    expect(cost.mediaCost.toString()).toBe("9420000");
    expect(cost.remuneration?.toString()).toBe("471000");
    expect(cost.rebatePassedBack.toString()).toBe("94200");
    expect(cost.totalLocal.toString()).toBe("9796800");
    expect(cost.totalEur.toString()).toBe("391872");
    expect(cost.eurFormula).toBe("9,796,800.00 CZK / 25.00 CZK per EUR = 391,872.00 EUR");
  });

  it("agency B: media 9,030,000 + retainer 720,000 = 9,750,000 CZK = 390,000 EUR; retained rebate not subtracted", () => {
    const cost = complete(countryCost(czPlan(), agencyB, expected, czkRate));
    expect(cost.mediaCost.toString()).toBe("9030000");
    expect(cost.remuneration?.toString()).toBe("720000");
    expect(cost.rebatePassedBack.toString()).toBe("0");
    expect(cost.totalLocal.toString()).toBe("9750000");
    expect(cost.totalEur.toString()).toBe("390000");
    expect(cost.notes.map((n) => n.kind)).toContain("rebate_retained");
  });

  it("low scenario (−20%): A 7,837,440 is cheaper than B 7,944,000", () => {
    expect(complete(countryCost(czPlan(), agencyA, low, czkRate)).totalLocal.toString()).toBe("7837440");
    expect(complete(countryCost(czPlan(), agencyB, low, czkRate)).totalLocal.toString()).toBe("7944000");
  });

  it("high scenario (+20%): A 11,756,160 and B 11,556,000", () => {
    expect(complete(countryCost(czPlan(), agencyA, high, czkRate)).totalLocal.toString()).toBe("11756160");
    expect(complete(countryCost(czPlan(), agencyB, high, czkRate)).totalLocal.toString()).toBe("11556000");
  });
});
