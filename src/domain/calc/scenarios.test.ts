import { describe, expect, it } from "vitest";
import { dec } from "./money";
import { awardScenarios, bestMixSaving, type ScenarioOffer } from "./scenarios";
import type { CountryCost, GroupCost } from "./types";

// Test-only builders: only the fields award scenarios read are meaningful.
const fx = { currency: "EUR" as const, ratePerEur: dec("1"), date: "2026-11-27", source: "test" };

function country(countryCode: string, totalEur: string | null): CountryCost {
  if (totalEur === null) {
    return { status: "incomplete", countryCode, currency: "EUR", lines: [], notes: [], missing: [{ field: "cpm.tv", reason: "not_stated" }] };
  }
  const t = dec(totalEur);
  return {
    status: "complete",
    countryCode,
    currency: "EUR",
    lines: [],
    notes: [],
    mediaCost: t,
    remuneration: null,
    remunerationAtGroupLevel: false,
    rebatePassedBack: dec("0"),
    totalLocal: t,
    totalEur: t,
    eurFormula: "",
    fx,
  };
}

function offer(
  offerId: string,
  agencyName: string,
  scope: "group" | "local",
  totals: Record<string, string | null>,
  opts: { excludedFromMix?: boolean; groupFeeEur?: string } = {},
): ScenarioOffer {
  const byCountry = Object.fromEntries(Object.entries(totals).map(([c, v]) => [c, country(c, v)]));
  const values = Object.values(byCountry);
  const allComplete = values.every((c) => c.status === "complete");
  const groupLines = opts.groupFeeEur
    ? [{ key: "group.fee", label: "Group fee", amount: dec(opts.groupFeeEur), currency: "EUR" as const, formula: "" }]
    : [];
  const partial = values
    .filter((c) => c.status === "complete")
    .reduce((s, c) => s.plus(c.status === "complete" ? c.totalEur : 0), dec("0"))
    .plus(groupLines.reduce((s, l) => s.plus(l.amount), dec("0")));
  const group: GroupCost = {
    status: allComplete ? "complete" : "incomplete",
    totalEur: allComplete ? partial : null,
    partialEur: partial,
    completeCount: values.filter((c) => c.status === "complete").length,
    countryCount: values.length,
    groupLines,
  };
  return {
    offerId,
    agencyName,
    scope,
    costs: { byCountry, group, groupMissing: [], excludedFromMix: opts.excludedFromMix ?? false },
  };
}

const COUNTRIES = ["CZ", "PL", "RO"];
const networkA = offer("a", "Alpha Network", "group", { CZ: "100", PL: "300", RO: "200" });
const networkB = offer("b", "Beta Collective", "group", { CZ: "120", PL: "280", RO: "190" });
const localPl = offer("pl", "Polish Local", "local", { PL: "250" });

describe("awardScenarios", () => {
  it("prices each group-wide network alone across all countries", () => {
    const results = awardScenarios([networkA, networkB, localPl], COUNTRIES, dec("0"));
    const alone = results.filter((r) => r.kind === "network_alone");
    expect(alone.map((r) => [r.offerId, r.totalEur?.toString()])).toEqual([
      ["a", "600"],
      ["b", "590"],
    ]);
  });

  it("best mix takes the cheapest complete offer per country from any agency", () => {
    const mix = awardScenarios([networkA, networkB, localPl], COUNTRIES, dec("0")).find((r) => r.kind === "best_mix");
    expect(mix?.perCountry.map((c) => [c.countryCode, c.offerId])).toEqual([
      ["CZ", "a"],
      ["PL", "pl"],
      ["RO", "b"],
    ]);
    expect(mix?.totalEur?.toString()).toBe("540");
    expect(mix?.agencies).toEqual(["Alpha Network", "Polish Local", "Beta Collective"]);
  });

  it("adds the coordination cost once per additional agency, to the best-mix total only", () => {
    const results = awardScenarios([networkA, networkB, localPl], COUNTRIES, dec("10"));
    const mix = results.find((r) => r.kind === "best_mix");
    expect(mix?.coordinationCostEur.toString()).toBe("20");
    expect(mix?.totalEur?.toString()).toBe("560");
    expect(results.find((r) => r.offerId === "a")?.totalEur?.toString()).toBe("600");
  });

  it("a network that misses a country or prices it incompletely is incomplete, not hidden", () => {
    const partial = offer("c", "Gamma", "group", { CZ: "90", PL: null, RO: "150" });
    const short = offer("d", "Delta", "group", { CZ: "95", PL: "260" });
    const results = awardScenarios([partial, short], COUNTRIES, dec("0"));
    expect(results.find((r) => r.offerId === "c")?.totalEur).toBeNull();
    const delta = results.find((r) => r.offerId === "d");
    expect(delta?.totalEur).toBeNull();
    expect(delta?.perCountry.find((c) => c.countryCode === "RO")).toMatchObject({ offerId: null, status: "incomplete" });
  });

  it("best mix is incomplete for a country without any complete offer", () => {
    const results = awardScenarios(
      [offer("a", "Alpha", "group", { CZ: "1", PL: null, RO: "1" })],
      COUNTRIES,
      dec("0"),
    );
    const mix = results.find((r) => r.kind === "best_mix");
    expect(mix?.totalEur).toBeNull();
    expect(mix?.perCountry.find((c) => c.countryCode === "PL")?.status).toBe("incomplete");
  });

  it("keeps an offer with a group-level fee out of the per-country mix", () => {
    const groupFee = offer("g", "Group Fee Network", "group", { CZ: "50", PL: "50", RO: "50" }, { excludedFromMix: true, groupFeeEur: "500" });
    const results = awardScenarios([groupFee, networkA], COUNTRIES, dec("0"));
    expect(results.find((r) => r.kind === "best_mix")?.perCountry.every((c) => c.offerId === "a")).toBe(true);
    // Alone, its group fee is part of its total.
    expect(results.find((r) => r.offerId === "g")?.totalEur?.toString()).toBe("650");
  });

  it("breaks a per-country tie by agency name and marks it", () => {
    const x = offer("x", "Zulu", "group", { CZ: "100" });
    const y = offer("y", "Alpha", "group", { CZ: "100" });
    const mix = awardScenarios([x, y], ["CZ"], dec("0")).find((r) => r.kind === "best_mix");
    expect(mix?.perCountry[0]).toMatchObject({ offerId: "y", tie: true });
  });

  it("records the runner-up per country so the gap to the next option can be shown", () => {
    const mix = awardScenarios([networkA, networkB, localPl], COUNTRIES, dec("0")).find((r) => r.kind === "best_mix");
    const pl = mix?.perCountry.find((c) => c.countryCode === "PL");
    expect(pl?.runnerUp?.offerId).toBe("b");
    expect(pl?.runnerUp?.totalEur.toString()).toBe("280");
    expect(mix?.perCountry.find((c) => c.countryCode === "CZ")?.runnerUp?.offerId).toBe("b");
  });
});

describe("bestMixSaving", () => {
  it("compares the best mix with the cheapest complete network", () => {
    const saving = bestMixSaving(awardScenarios([networkA, networkB, localPl], COUNTRIES, dec("0")));
    expect(saving).toMatchObject({ cheapestNetworkOfferId: "b" });
    expect(saving?.savingEur.toString()).toBe("50");
    expect(saving?.savingPct.toFixed(4)).toBe("8.4746");
  });

  it("can be negative when coordination costs outweigh the mix", () => {
    const saving = bestMixSaving(awardScenarios([networkA, networkB, localPl], COUNTRIES, dec("40")));
    expect(saving?.savingEur.toString()).toBe("-30");
  });

  it("is null without a complete best mix or a complete network", () => {
    expect(bestMixSaving(awardScenarios([localPl], COUNTRIES, dec("0")))).toBeNull();
  });
});
