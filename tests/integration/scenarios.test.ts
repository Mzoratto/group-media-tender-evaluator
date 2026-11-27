import { describe, expect, it } from "vitest";
import { getCostInputs } from "@/db/queries/tenders";
import { awardScenarios, bestMixSaving, dec, formatMoney, formatPct, scenarioFactor } from "@/domain/calc";
import { scenarioOffers } from "@/lib/tender-costs";
import { MAIN_TENDER_ID } from "../../seed/data/tender";

// Pins the seeded award scenarios (plan README, "Seed design"). Coordination cost 0, as seeded.
async function scenarios(adjustPct: string) {
  const inputs = await getCostInputs(MAIN_TENDER_ID);
  if (!inputs) throw new Error("seeded tender missing");
  const results = awardScenarios(scenarioOffers(inputs, scenarioFactor(dec(adjustPct))), inputs.countries, dec("0"));
  const byLabel = Object.fromEntries(results.map((r) => [r.label, r.totalEur ? formatMoney(r.totalEur, "EUR") : null]));
  const saving = bestMixSaving(results);
  return {
    results,
    byLabel,
    saving: saving && { eur: formatMoney(saving.savingEur, "EUR"), pct: formatPct(saving.savingPct, 2) },
    cheapest: results.find((r) => r.offerId === saving?.cheapestNetworkOfferId)?.label,
  };
}

describe("seeded award scenarios", () => {
  it("expected: the best mix uses all four agencies and beats the cheapest network (Tessaride)", async () => {
    const s = await scenarios("0");
    const mix = s.results.find((r) => r.kind === "best_mix");
    expect(mix?.perCountry.map((c) => [c.countryCode, c.agencyName])).toEqual([
      ["CZ", "Ombrevale Media Network"],
      ["SK", "Tessaride Collective"],
      ["PL", "Wrzosmark Media"],
      ["RO", "Oltenvia Media"],
      ["HR", "Ombrevale Media Network"],
      ["ME", "Ombrevale Media Network"],
      ["LT", "Ombrevale Media Network"],
    ]);
    expect(s.byLabel).toEqual({
      "Ombrevale Media Network alone": "10,379,460.39 EUR",
      "Tessaride Collective alone": "10,325,891.68 EUR",
      "Best mix (4 agencies)": "9,807,228.82 EUR",
    });
    expect(s.cheapest).toBe("Tessaride Collective alone");
    expect(s.saving).toEqual({ eur: "518,662.86 EUR", pct: "5.02%" });
  });

  it("low (−20%): Ombrevale becomes the cheaper network", async () => {
    const s = await scenarios("-20");
    expect(s.byLabel).toEqual({
      "Ombrevale Media Network alone": "8,314,968.31 EUR",
      "Tessaride Collective alone": "8,321,433.34 EUR",
      "Best mix (4 agencies)": "7,901,890.03 EUR",
    });
    expect(s.cheapest).toBe("Ombrevale Media Network alone");
    expect(s.saving).toEqual({ eur: "413,078.28 EUR", pct: "4.97%" });
  });

  it("high (+20%)", async () => {
    const s = await scenarios("20");
    expect(s.byLabel).toEqual({
      "Ombrevale Media Network alone": "12,443,352.46 EUR",
      "Tessaride Collective alone": "12,330,350.01 EUR",
      "Best mix (4 agencies)": "11,712,567.60 EUR",
    });
    expect(s.cheapest).toBe("Tessaride Collective alone");
    expect(s.saving).toEqual({ eur: "617,782.41 EUR", pct: "5.01%" });
  });
});
