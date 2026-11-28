import type Decimal from "decimal.js";
import type { FlagView } from "@/db/queries/compliance";
import type { OfferNegotiation } from "@/db/queries/negotiation";
import type { OfferSummary, ReviewField } from "@/db/queries/offers";
import type { OfferScoring, TenderScoring } from "@/db/queries/scoring";
import type { TenderCostInputs } from "@/db/queries/tenders";
import type { BestComparison, BestMixSaving, OfferCosts, ScenarioResult, ScoreComparison } from "@/domain/calc";
import type { CriteriaStatus } from "@/domain/criteria-status";
import type { WorkLeft } from "@/domain/workspace";
import { withCountry } from "@/lib/country-view";
import type { ResolvedScenario } from "@/lib/tender-costs";

export type CostView = "normalised" | "raw";
export type WorkspaceTab = "matrix" | "clarifications";

/** One offer as the workspace shows it: in a country view only offers covering that country, and only its items. */
export type WorkspaceOffer = {
  offerId: string;
  agencyName: string;
  scope: "group" | "local";
  homeCountry: string | null;
  countries: string[];
  summary: OfferSummary;
  costs: OfferCosts;
  scoring: OfferScoring | undefined;
  /** In the view: the country's flags and the whole-offer ones. */
  flags: FlagView[];
  fieldsToReview: number;
  /** Rounds, revised figures and the saving against the first offer (in the view's scope). */
  negotiation: OfferNegotiation | undefined;
};

export type Workspace = {
  tenderId: string;
  tender: TenderCostInputs["tender"];
  country: string | null;
  countryParam: string | null;
  scenario: ResolvedScenario;
  cost: CostView;
  tab: WorkspaceTab;
  offers: WorkspaceOffer[];
  /** All offers received, whatever the view (the summary card is whole tender). */
  received: OfferSummary[];
  criteria: TenderScoring["criteria"];
  criteriaStatus: CriteriaStatus | null;
  results: ScenarioResult[];
  networks: BestComparison | null;
  saving: BestMixSaving | null;
  scores: ScoreComparison | null;
  work: WorkLeft;
};

/** Links to where each value comes from, keeping the country view and the scenario. */
export function sourceLinks(ws: Pick<Workspace, "tenderId" | "countryParam" | "scenario">) {
  const base = `/tenders/${ws.tenderId}`;
  const scenario = ws.scenario.scenario === "expected" ? "" : `?scenario=${ws.scenario.scenario}`;
  const at = (path: string, anchor = "") => withCountry(`${base}${path}`, ws.countryParam) + anchor;
  return {
    field: (offerId: string, field: Pick<ReviewField, "id"> | undefined) => at(`/offers/${offerId}${field ? `?show=all&field=${field.id}` : ""}`),
    offer: (offerId: string) => at(`/offers/${offerId}?show=all`),
    offers: () => at("/offers"),
    cost: (offerId: string) => withCountry(`${base}/costs${scenario}`, ws.countryParam) + `#cost-${offerId}`,
    scenarios: () => withCountry(`${base}/scenarios${scenario}`, ws.countryParam),
    weighted: () => at("/scoring", "#summary-heading"),
    criterion: (criterionId: string) => at("/scoring", `#criterion-${criterionId}`),
    compliance: () => at("/compliance"),
    negotiation: (offerId: string) => at("/negotiation", `#offer-${offerId}`),
  };
}
export type SourceLinks = ReturnType<typeof sourceLinks>;

/** The offer's group field (country null) or its field for one country. */
export const fieldOf = (summary: OfferSummary, key: string, country: string | null = null): ReviewField | undefined =>
  summary.fields.find((f) => f.fieldKey === key && f.countryCode === country);

/** The country price field that states how the agency is paid there (commission, fixed fee or retainer). */
export const priceFieldOf = (summary: OfferSummary, country: string): ReviewField | undefined =>
  ["commission", "fixed_fee_annual", "retainer_monthly"].map((k) => fieldOf(summary, k, country)).find((f) => f && f.verification !== "not_stated");

/** The weighted score shown: the country's in a country view, else budget-weighted over the offer's countries. */
export const weightedOf = (o: WorkspaceOffer, country: string | null): Decimal | null =>
  (country ? o.scoring?.perCountry[country]?.weighted.value : o.scoring?.overall) ?? null;
