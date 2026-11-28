import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CountryNote } from "@/components/scope";
import { networkComparison } from "@/components/award-badges";
import { Clarifications } from "@/components/workspace/clarifications";
import { ControlBar } from "@/components/workspace/control-bar";
import { DrawerContent } from "@/components/workspace/drawer-content";
import { Matrix } from "@/components/workspace/matrix";
import { sourceLinks, type Workspace, type WorkspaceOffer } from "@/components/workspace/model";
import { OfferDrawers } from "@/components/workspace/offer-drawer";
import { SummaryCard } from "@/components/workspace/summary-card";
import { getClarificationCounts } from "@/db/queries/clarifications";
import { getReviewItems, offerFlags } from "@/db/queries/compliance";
import { getBlinding } from "@/db/queries/blinding";
import { getOfferComparison } from "@/db/queries/offers";
import { getNegotiation } from "@/db/queries/negotiation";
import { compareNetworkScores, getScoring } from "@/db/queries/scoring";
import { getCostInputs } from "@/db/queries/tenders";
import { awardScenarios, bestMixSaving, offerCosts } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { criteriaFixedStatus } from "@/domain/criteria-status";
import { workLeft } from "@/domain/workspace";
import { getCountryView } from "@/lib/tender-country-view";
import { resolveScenario, scenarioOffers } from "@/lib/tender-costs";

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

/**
 * The evaluation workspace (DS2, D48): the tender summary, the controls, and the offers side by side with every value
 * linked to its source. It never names a winner: near-ties read "Effectively equal" with the gap (D24).
 */
export default async function WorkspacePage({ params, searchParams }: PageProps<"/tenders/[id]">) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const [rawInputs, rawScoring, view, rawSummaries, rawReviews, clarificationCounts, { blinder }] = await Promise.all([
    getCostInputs(id),
    getScoring(id),
    getCountryView(id, query.country),
    getOfferComparison(id),
    getReviewItems(id),
    getClarificationCounts(id),
    getBlinding(id),
  ]);
  if (!rawInputs || !rawScoring) notFound();
  // Blind scoring (D53): every value read is blinded once here, before anything is derived or rendered.
  const inputs = blinder.deep(rawInputs);
  const scoring = blinder.deep(rawScoring);
  const summaries = blinder.deep(rawSummaries);
  const reviews = blinder.deep(rawReviews);
  const { tender } = inputs;
  const scenario = resolveScenario(query.scenario, tender);
  const country = view.country;
  const negotiation = blinder.deep((await getNegotiation(id, country)) ?? []);
  const results = awardScenarios(scenarioOffers(inputs, scenario.factor), inputs.countries, tender.coordinationCostEur);

  // Flags per offer (whole tender, for the counts' filter) and the offers shown in this view.
  const flagsByOffer = new Map(summaries.map((s) => [s.offerId, offerFlags(s, tender, reviews)]));
  const here = (code: string | null) => country === null || code === null || code === country;
  const offers: WorkspaceOffer[] = inputs.offers
    .filter((o) => country === null || o.input.countries.includes(country))
    .flatMap((o) => {
      const summary = summaries.find((s) => s.offerId === o.offerId);
      if (!summary) return [];
      return [
        {
          offerId: o.offerId,
          agencyName: o.agencyName,
          scope: o.agencyScope,
          homeCountry: o.homeCountry,
          countries: o.input.countries,
          summary,
          costs: offerCosts(inputs.plans, inputs.fx, o.input, scenario.factor),
          scoring: scoring.offers.find((s) => s.offerId === o.offerId),
          flags: (flagsByOffer.get(o.offerId) ?? []).filter((f) => here(f.countryCode)),
          fieldsToReview: summary.fields.filter((f) => f.reviewStatus === "pending" && here(f.countryCode)).length,
          negotiation: negotiation.find((n) => n.offerId === o.offerId),
        },
      ];
    });
  const suggestions = new Map(
    scoring.offers.map((o) => [o.offerId, Object.values(o.hand).filter((h) => h.suggestion?.status === "pending").length]),
  );

  const ws: Workspace = {
    tenderId: id,
    tender,
    country,
    countryParam: view.param,
    scenario,
    cost: one(query.cost) === "raw" ? "raw" : "normalised",
    tab: one(query.view) === "clarifications" ? "clarifications" : "matrix",
    offers,
    received: summaries,
    criteria: scoring.criteria,
    criteriaStatus: criteriaFixedStatus(
      scoring.criteria.map((c) => c.fixedOn),
      summaries.map((s) => s.receivedOn),
    ),
    results,
    networks: networkComparison(results, tender.nearTieTolerancePct),
    saving: bestMixSaving(results),
    scores: compareNetworkScores(scoring),
    work: workLeft(summaries, flagsByOffer, suggestions, country),
  };
  const links = sourceLinks(ws);

  return (
    <div className="space-y-4">
      <CountryNote note={view.note} />
      <SummaryCard ws={ws} links={links} />
      <ControlBar ws={ws} clarifications={clarificationCounts.unanswered} />
      {ws.tab === "clarifications" ? (
        <Clarifications tenderId={id} reference={tender.reference} country={country} countryParam={view.param} ask={one(query.ask) || undefined} />
      ) : (
        <section aria-labelledby="offers-heading">
          {offers.length === 0 ? (
            <div className="card space-y-1 border-dashed p-6">
              <h2 id="offers-heading" className="text-base font-black tracking-tight">
                Offers received
              </h2>
              <p className="text-sm text-muted">{country ? `No offer covers ${countryName(country)}.` : "No offers received yet."}</p>
            </div>
          ) : (
            // The matrix carries the section heading in its corner cell, to keep the offers on the first screen.
            <OfferDrawers drawers={offers.map((o) => ({ offerId: o.offerId, content: <DrawerContent ws={ws} o={o} links={links} /> }))}>
              <Matrix ws={ws} links={links} />
            </OfferDrawers>
          )}
        </section>
      )}
    </div>
  );
}
