import type Decimal from "decimal.js";
import { sum, ZERO } from "./money";
import { cheapestFullCoverage, type OfferCosts } from "./tender";

export type ScenarioOffer = { offerId: string; agencyName: string; scope: "group" | "local"; costs: OfferCosts };

export type ScenarioCountry = {
  countryCode: string;
  offerId: string | null;
  agencyName: string | null;
  status: "complete" | "incomplete";
  totalEur: Decimal | null;
  /** Another offer had exactly the same total; the winner was chosen by agency name. */
  tie: boolean;
  /** Best mix only: the next-cheapest complete offer in this country, to show the gap (D24). */
  runnerUp: { offerId: string; agencyName: string; totalEur: Decimal } | null;
};

export type ScenarioResult = {
  kind: "network_alone" | "best_mix";
  /** The network's offer; null for the best mix. */
  offerId: string | null;
  label: string;
  perCountry: ScenarioCountry[];
  /** Best mix: coordination cost × (agencies − 1). Networks: 0. */
  coordinationCostEur: Decimal;
  /** Null when any country is incomplete. */
  totalEur: Decimal | null;
  /** Agency names in the order they first win a country. */
  agencies: string[];
};

export type BestMixSaving = { cheapestNetworkOfferId: string; savingEur: Decimal; savingPct: Decimal };

/**
 * Group-level award scenarios: each group-wide network alone, and the best mix (per country the
 * lowest-cost complete offer from any agency, plus a coordination cost per additional agency).
 * The best mix is chosen on cost only; the coordination cost does not affect which offer wins.
 */
export function awardScenarios(offers: ScenarioOffer[], countries: string[], coordinationCostEur: Decimal): ScenarioResult[] {
  const networks: ScenarioResult[] = offers
    .filter((o) => o.scope === "group")
    .map((o) => {
      const perCountry = countries.map((code): ScenarioCountry => {
        const cost = o.costs.byCountry[code];
        const complete = cost?.status === "complete";
        return {
          countryCode: code,
          offerId: cost ? o.offerId : null,
          agencyName: cost ? o.agencyName : null,
          status: complete ? "complete" : "incomplete",
          totalEur: complete ? cost.totalEur : null,
          tie: false,
          runnerUp: null,
        };
      });
      const coversAll = perCountry.every((c) => c.status === "complete");
      return {
        kind: "network_alone",
        offerId: o.offerId,
        label: `${o.agencyName} alone`,
        perCountry,
        coordinationCostEur: ZERO,
        totalEur: coversAll && o.costs.group.totalEur ? o.costs.group.totalEur : null,
        agencies: [o.agencyName],
      };
    });

  const eligible = offers.filter((o) => !o.costs.excludedFromMix);
  const mixCountries = countries.map((code): ScenarioCountry => {
    const candidates = eligible
      .flatMap((o) => {
        const cost = o.costs.byCountry[code];
        return cost?.status === "complete" ? [{ offer: o, total: cost.totalEur }] : [];
      })
      .sort((a, b) => a.total.comparedTo(b.total) || a.offer.agencyName.localeCompare(b.offer.agencyName));
    const winner = candidates[0];
    if (!winner) {
      return { countryCode: code, offerId: null, agencyName: null, status: "incomplete", totalEur: null, tie: false, runnerUp: null };
    }
    const second = candidates[1];
    return {
      countryCode: code,
      offerId: winner.offer.offerId,
      agencyName: winner.offer.agencyName,
      status: "complete",
      totalEur: winner.total,
      tie: second !== undefined && second.total.equals(winner.total),
      runnerUp: second ? { offerId: second.offer.offerId, agencyName: second.offer.agencyName, totalEur: second.total } : null,
    };
  });
  const agencies = [...new Set(mixCountries.flatMap((c) => (c.agencyName ? [c.agencyName] : [])))];
  const coordination = coordinationCostEur.times(Math.max(agencies.length - 1, 0));
  const mixComplete = mixCountries.every((c) => c.status === "complete");

  const bestMix: ScenarioResult = {
    kind: "best_mix",
    offerId: null,
    label: `Best mix (${agencies.length} ${agencies.length === 1 ? "agency" : "agencies"})`,
    perCountry: mixCountries,
    coordinationCostEur: coordination,
    totalEur: mixComplete ? sum(mixCountries.map((c) => c.totalEur ?? ZERO)).plus(coordination) : null,
    agencies,
  };

  return [...networks, bestMix];
}

/** Saving of the best mix against the cheapest complete group-wide network. Negative if the mix costs more. */
export function bestMixSaving(results: ScenarioResult[]): BestMixSaving | null {
  const mix = results.find((r) => r.kind === "best_mix");
  const networks = results.filter((r) => r.kind === "network_alone" && r.offerId !== null);
  const cheapestId = cheapestFullCoverage(
    networks.map((r) => ({ offerId: r.offerId ?? "", countries: r.perCountry.map((c) => c.countryCode), totalEur: r.totalEur })),
    mix?.perCountry.map((c) => c.countryCode) ?? [],
  );
  const cheapest = networks.find((r) => r.offerId === cheapestId);
  if (!mix?.totalEur || !cheapest?.totalEur || cheapestId === null) return null;
  const savingEur = cheapest.totalEur.minus(mix.totalEur);
  return { cheapestNetworkOfferId: cheapestId, savingEur, savingPct: savingEur.dividedBy(cheapest.totalEur).times(100) };
}
