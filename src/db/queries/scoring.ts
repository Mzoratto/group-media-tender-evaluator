import type Decimal from "decimal.js";
import { asc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { getReviewItems, offerFlags, type FlagView } from "@/db/queries/compliance";
import { getOfferComparison } from "@/db/queries/offers";
import { getCostInputs, type TenderHeader } from "@/db/queries/tenders";
import { criteria, scores, scoreSuggestions, users } from "@/db/schema";
import {
  aggregateScores,
  compareScores,
  dec,
  fxFor,
  offerCosts,
  optionScoreComponents,
  priceScores,
  scenarioFactor,
  scenarioScore,
  toEur,
  weightedScore,
  type Aggregate,
  type PriceScore,
  type ScenarioResult,
  type ScoreComparison,
  type ScoreComponents,
} from "@/domain/calc";
import type { FlagType } from "@/domain/flags";

/** D5: the flags shown beside the Commercial terms score. */
const COMMERCIAL_TERMS_FLAGS: FlagType[] = ["payment_terms_worse", "payment_terms_not_stated", "notice_too_long", "missing_audit_rights"];

export type ScoringCriterion = {
  id: string;
  name: string;
  description: string;
  kind: "commercial" | "quality";
  method: "price_formula" | "hand_scored";
  weight: number;
  /** D50: the day the criterion was fixed, "YYYY-MM-DD". */
  fixedOn: string;
};
export type ScoreEntry = { scorerId: string; scorerName: string; score: number; comment: string; updatedAt: Date; fromSuggestion: boolean };
export type SuggestionView = {
  id: string;
  suggestedScore: number;
  reasoning: string;
  sourceLabel: string;
  model: string | null;
  status: "pending" | "accepted" | "changed";
  resolvedByName: string | null;
  resolvedAt: Date | null;
  finalScore: number | null;
  finalComment: string | null;
};
export type HandCell = { aggregate: Aggregate | null; entries: ScoreEntry[]; suggestion: SuggestionView | null };
export type CountryScore = { price: PriceScore; weighted: { value: Decimal | null; missing: string[] } };
export type OfferScoring = {
  offerId: string;
  agencyName: string;
  scope: "group" | "local";
  countries: string[];
  hand: Record<string, HandCell>;
  perCountry: Record<string, CountryScore>;
  /** Budget-weighted over the offer's own countries. */
  overall: Decimal | null;
  commercialFlags: FlagView[];
};
export type TenderScoring = {
  tender: TenderHeader;
  criteria: ScoringCriterion[];
  countries: string[];
  budgetsEur: Record<string, Decimal>;
  offers: OfferScoring[];
};

export async function getScoring(tenderId: string): Promise<TenderScoring | null> {
  const inputs = await getCostInputs(tenderId);
  if (!inputs) return null;
  const resolver = alias(users, "resolver");
  const [criteriaRows, scoreRows, suggestionRows, comparison, reviews] = await Promise.all([
    db.select().from(criteria).where(eq(criteria.tenderId, tenderId)).orderBy(asc(criteria.sort)),
    db
      .select({ s: scores, name: users.name })
      .from(scores)
      .innerJoin(users, eq(users.id, scores.scorerId))
      .where(eq(scores.tenderId, tenderId))
      .orderBy(asc(users.name)),
    db
      .select({ s: scoreSuggestions, resolvedByName: resolver.name })
      .from(scoreSuggestions)
      .leftJoin(resolver, eq(resolver.id, scoreSuggestions.resolvedBy))
      .where(eq(scoreSuggestions.tenderId, tenderId)),
    getOfferComparison(tenderId),
    getReviewItems(tenderId),
  ]);

  const crit: ScoringCriterion[] = criteriaRows.map((c) => ({
    id: c.id,
    name: c.name,
    description: c.description,
    kind: c.kind as ScoringCriterion["kind"],
    method: c.method as ScoringCriterion["method"],
    weight: c.weight,
    fixedOn: c.fixedOn,
  }));
  const budgetsEur = Object.fromEntries(
    inputs.countries.map((c) => [c, toEur(inputs.plans[c].budget, fxFor(inputs.fx, inputs.plans[c].currency)).eur]),
  );

  // Price uses the expected scenario whatever the scenario switch shows.
  const expected = scenarioFactor(dec("0"));
  const costs = new Map(inputs.offers.map((o) => [o.offerId, offerCosts(inputs.plans, inputs.fx, o.input, expected)]));
  const price = new Map(
    inputs.countries.map((c) => [
      c,
      priceScores(
        inputs.offers
          .filter((o) => o.input.countries.includes(c))
          .map((o) => {
            const cost = costs.get(o.offerId)?.byCountry[c];
            return { offerId: o.offerId, totalEur: cost?.status === "complete" ? cost.totalEur : null };
          }),
      ),
    ]),
  );

  const offers: OfferScoring[] = inputs.offers.map((o) => {
    const hand: Record<string, HandCell> = {};
    for (const c of crit.filter((x) => x.method === "hand_scored")) {
      const entries = scoreRows
        .filter(({ s }) => s.offerId === o.offerId && s.criterionId === c.id)
        .map(({ s, name }) => ({ scorerId: s.scorerId, scorerName: name, score: s.score, comment: s.comment, updatedAt: s.updatedAt, fromSuggestion: s.suggestionId !== null }));
      // A live "Suggest score" may add a new pending suggestion after an earlier one was resolved: show the open one.
      const cellSuggestions = suggestionRows.filter(({ s }) => s.offerId === o.offerId && s.criterionId === c.id);
      const sug = cellSuggestions.find(({ s }) => s.status === "pending") ?? cellSuggestions[0];
      hand[c.id] = {
        aggregate: aggregateScores(entries.map((e) => e.score)),
        entries,
        suggestion: sug
          ? {
              id: sug.s.id,
              suggestedScore: sug.s.suggestedScore,
              reasoning: sug.s.reasoning,
              sourceLabel: sug.s.sourceLabel,
              model: sug.s.model,
              status: sug.s.status as SuggestionView["status"],
              resolvedByName: sug.resolvedByName,
              resolvedAt: sug.s.resolvedAt,
              finalScore: sug.s.finalScore,
              finalComment: sug.s.finalComment,
            }
          : null,
      };
    }
    const perCountry: Record<string, CountryScore> = {};
    for (const c of o.input.countries) {
      const p = price.get(c)?.get(o.offerId) ?? { score: null, totalEur: null, lowestEur: null };
      perCountry[c] = {
        price: p,
        weighted: weightedScore(
          crit.map((x) => ({ criterion: x.name, weight: x.weight, score: x.method === "price_formula" ? p.score : (hand[x.id]?.aggregate?.mean ?? null) })),
        ),
      };
    }
    const summary = comparison.find((x) => x.offerId === o.offerId);
    return {
      offerId: o.offerId,
      agencyName: o.agencyName,
      scope: o.agencyScope,
      countries: o.input.countries,
      hand,
      perCountry,
      overall: scenarioScore(o.input.countries.map((c) => ({ countryCode: c, weighted: perCountry[c].weighted.value, budgetEur: budgetsEur[c] }))),
      commercialFlags: summary ? offerFlags(summary, inputs.tender, reviews).filter((f) => COMMERCIAL_TERMS_FLAGS.includes(f.type)) : [],
    };
  });

  return { tender: inputs.tender, criteria: crit, countries: inputs.countries, budgetsEur, offers };
}

/** Scenario score: each country's weighted score of the offer that wins it in the scenario, budget-weighted. */
export function scoreOfScenario(result: ScenarioResult, scoring: TenderScoring): Decimal | null {
  return scenarioScore(
    result.perCountry.map((c) => ({
      countryCode: c.countryCode,
      weighted: c.offerId ? (scoring.offers.find((o) => o.offerId === c.offerId)?.perCountry[c.countryCode]?.weighted.value ?? null) : null,
      budgetEur: scoring.budgetsEur[c.countryCode],
    })),
  );
}

/** Stable id of an award option: the network's offer id, or "best_mix". */
export const optionIdOf = (result: ScenarioResult): string => result.offerId ?? "best_mix";

/** Award options ranked by score with the tender's score tolerance (score near-ties). */
export function compareAwardOptions(results: ScenarioResult[], scoring: TenderScoring): ScoreComparison | null {
  return compareScores(
    results.flatMap((r) => {
      const score = scoreOfScenario(r, scoring);
      return score ? [{ id: optionIdOf(r), score }] : [];
    }),
    scoring.tender.scoreTolerancePoints,
  );
}

/** Group-wide networks ranked by their overall score (local agencies cover one country and are not ranked). */
export function compareNetworkScores(scoring: TenderScoring): ScoreComparison | null {
  return compareScores(
    scoring.offers.flatMap((o) => (o.scope === "group" && o.overall ? [{ id: o.offerId, score: o.overall }] : [])),
    scoring.tender.scoreTolerancePoints,
  );
}

/** Per-country inputs of an option's score, split into price and hand-scored parts (for the price-weight sensitivity). */
export function optionComponents(result: ScenarioResult, scoring: TenderScoring): ScoreComponents | null {
  const hand = scoring.criteria.filter((c) => c.method === "hand_scored");
  return optionScoreComponents(
    result.perCountry.map((c) => {
      const offer = scoring.offers.find((o) => o.offerId === c.offerId);
      return {
        budgetEur: scoring.budgetsEur[c.countryCode],
        price: offer?.perCountry[c.countryCode]?.price.score ?? null,
        hand: hand.map((h) => ({ weight: h.weight, score: offer?.hand[h.id]?.aggregate?.mean ?? null })),
      };
    }),
  );
}
