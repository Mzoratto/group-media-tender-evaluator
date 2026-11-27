import type Decimal from "decimal.js";
import type { TenderCostInputs, TenderHeader } from "@/db/queries/tenders";
import { dec, formatPct, offerCosts, scenarioFactor, type ScenarioOffer } from "@/domain/calc";

export const SCENARIOS = ["low", "expected", "high"] as const;
export type Scenario = (typeof SCENARIOS)[number];

export type ResolvedScenario = {
  scenario: Scenario;
  adjustPct: Decimal;
  factor: Decimal;
  /** "Low (-20%)", "Expected", "High (+20%)": switch labels. */
  labels: Record<Scenario, string>;
  /** "Low scenario (-20%)": prose label for the selected scenario. */
  name: string;
};

/** Reads `?scenario=` (shared by the costs and scenarios pages) against the tender's percentages. */
export function resolveScenario(raw: string | string[] | undefined, tender: TenderHeader): ResolvedScenario {
  const scenario = SCENARIOS.find((s) => s === raw) ?? "expected";
  const pct = { low: tender.scenarioLowPct, expected: dec("0"), high: tender.scenarioHighPct };
  const label = (s: Scenario): string =>
    s === "expected" ? "Expected" : `${s === "low" ? "Low" : "High"} (${pct[s].isPositive() && !pct[s].isZero() ? "+" : ""}${formatPct(pct[s], 0)})`;
  const labels = { low: label("low"), expected: label("expected"), high: label("high") };
  return {
    scenario,
    adjustPct: pct[scenario],
    factor: scenarioFactor(pct[scenario]),
    labels,
    name: scenario === "expected" ? "Expected scenario" : labels[scenario].replace(" (", " scenario ("),
  };
}

/** Each offer's costs on the reference plan for one scenario, in award-scenario form. */
export function scenarioOffers(inputs: TenderCostInputs, factor: Decimal): ScenarioOffer[] {
  return inputs.offers.map((o) => ({
    offerId: o.offerId,
    agencyName: o.agencyName,
    scope: o.agencyScope,
    costs: offerCosts(inputs.plans, inputs.fx, o.input, factor),
  }));
}
