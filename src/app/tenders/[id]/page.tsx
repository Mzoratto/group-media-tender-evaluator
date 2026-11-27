import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ScoreBadge } from "@/components/award-badges";
import { CountryNote, ScopeBlock } from "@/components/scope";
import { LocalAndEur } from "@/components/local-and-eur";
import { getOfferComparison } from "@/db/queries/offers";
import { compareNetworkScores, getScoring } from "@/db/queries/scoring";
import { getCostInputs } from "@/db/queries/tenders";
import { dec, formatMoney, formatScore, offerCosts, scenarioFactor } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { countryHeadline, offerHeadline } from "@/domain/offer-summary";
import { withCountry } from "@/lib/country-view";
import { getCountryView } from "@/lib/tender-country-view";

export default async function TenderOverviewPage({ params, searchParams }: PageProps<"/tenders/[id]">) {
  await connection();
  const { id } = await params;
  const [inputs, scoring, view, summaries] = await Promise.all([
    getCostInputs(id),
    getScoring(id),
    getCountryView(id, (await searchParams).country),
    getOfferComparison(id),
  ]);
  if (!inputs) notFound();
  const { tender } = inputs;
  // Score near-ties: only group-wide networks are ranked against each other; local agencies cover one country.
  const networkScores = scoring ? compareNetworkScores(scoring) : null;
  const expected = scenarioFactor(dec("0"));
  const inView = view.country;
  const offers = inputs.offers
    .filter((o) => !inView || o.input.countries.includes(inView))
    .map((offer) => ({ offer, costs: offerCosts(inputs.plans, inputs.fx, offer.input, expected) }));
  const scoreOf = (oid: string) => scoring?.offers.find((o) => o.offerId === oid);
  const href = (path: string) => withCountry(`/tenders/${tender.id}${path}`, view.param);

  const facts: [string, string][] = [
    ["Contract length", `${tender.contractMonths} months`],
    ["Requested payment terms", `${tender.requestedPaymentDays} days`],
    ["Maximum notice period", `${tender.maxNoticeDays} days`],
    ["Audit rights", tender.auditRightsRequired ? "Required" : "Not required"],
    [
      "Savings baseline",
      tender.savingsBaselineEur
        ? `${formatMoney(tender.savingsBaselineEur, "EUR")} (${tender.savingsBaselineLabel ?? "unlabelled"})`
        : "Not set",
    ],
  ];

  return (
    <div className="space-y-8">
      <CountryNote note={view.note} />
      <ScopeBlock scope="tender" active={inView !== null}>
        <dl className="card grid gap-x-6 gap-y-4 p-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="label-caps text-muted">{label}</dt>
              <dd className="mt-1 font-bold">{value}</dd>
            </div>
          ))}
        </dl>
      </ScopeBlock>

      <section aria-labelledby="offers-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="offers-heading" className="text-lg font-black tracking-tight">
            Offers received
          </h2>
          <p className="text-sm text-muted">
            {inView ? `Annual cost in ${countryName(inView)} on the expected scenario.` : "Annual cost on the expected scenario, all covered countries, in EUR."}
          </p>
        </div>
        {offers.length === 0 ? (
          <p className="card border-dashed p-6 text-sm text-muted">
            {inView ? `No offer covers ${countryName(inView)}.` : "No offers received yet."}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {offers.map(({ offer, costs }) => {
              const summary = summaries.find((s) => s.offerId === offer.offerId);
              const headline = summary ? (inView ? countryHeadline(summary.fields, inView) : offerHeadline(summary.fields, summary.countries)) : "Not stated";
              const overall = scoreOf(offer.offerId)?.overall;
              const countryScore = inView ? scoreOf(offer.offerId)?.perCountry[inView]?.weighted.value : null;
              return (
                <article key={offer.offerId} className="card flex flex-col p-5">
                  <h3 className="text-base font-extrabold">{offer.agencyName}</h3>
                  <p className="mt-1">
                    <span className={`pill ${offer.agencyScope === "group" ? "pill-dark" : "pill-ask"}`}>
                      {offer.agencyScope === "group" ? "Group-wide network" : `Local agency · ${countryName(offer.homeCountry ?? "")}`}
                    </span>
                  </p>
                  <dl className="mt-4 space-y-3 text-sm">
                    <div>
                      <dt className="label-caps text-muted">Pricing</dt>
                      <dd className="mt-0.5 font-bold">{headline}</dd>
                    </div>
                    {inView ? (
                      <>
                        <div>
                          <dt className="label-caps text-muted">Expected annual cost in {countryName(inView)}</dt>
                          <dd className="mt-0.5 text-lg font-extrabold">
                            <LocalAndEur cost={costs.byCountry[inView]} />
                          </dd>
                        </div>
                        <div>
                          <dt className="label-caps text-muted">Weighted score in {countryName(inView)}</dt>
                          <dd className="mt-0.5 tabular-nums">
                            {countryScore ? <span className="font-extrabold">{formatScore(countryScore)} / 100</span> : <span className="pill pill-warn">Incomplete</span>}
                          </dd>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <dt className="label-caps text-muted">Countries</dt>
                          <dd className="mt-0.5">{offer.input.countries.join(", ")}</dd>
                        </div>
                        <div>
                          <dt className="label-caps text-muted">Expected annual cost (EUR)</dt>
                          <dd className="mt-0.5 text-xl font-black tabular-nums">
                            {costs.group.totalEur ? (
                              formatMoney(costs.group.totalEur, "EUR")
                            ) : (
                              <span className="pill pill-warn">
                                Incomplete ({costs.group.completeCount}/{costs.group.countryCount} countries)
                              </span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="label-caps text-muted">Weighted score (budget-weighted over its countries)</dt>
                          <dd className="mt-0.5 tabular-nums">
                            {overall ? <span className="font-extrabold">{formatScore(overall)} / 100</span> : <span className="pill pill-warn">Incomplete</span>}
                            <ScoreBadge
                              id={offer.offerId}
                              comparison={networkScores}
                              scoreOf={(oid) => scoreOf(oid)?.overall ?? undefined}
                              labelOf={(oid) => inputs.offers.find((o) => o.offerId === oid)?.agencyName ?? oid}
                            />
                          </dd>
                        </div>
                      </>
                    )}
                  </dl>
                  <p className="mt-auto pt-4 text-xs text-muted">
                    Received {offer.receivedOn} · extraction {offer.extractionLabel}
                  </p>
                </article>
              );
            })}
          </div>
        )}
        {inView && offers.length > 0 && (
          <ScopeBlock scope="group" active>
            <table className="w-full text-sm" aria-label="Group totals of these offers">
              <thead className="text-left">
                <tr>
                  <th scope="col" className="label-caps py-2 pr-3 text-muted">Offer</th>
                  <th scope="col" className="label-caps py-2 pr-3 text-right text-muted">Expected annual cost, all its countries (EUR)</th>
                  <th scope="col" className="label-caps py-2 text-right text-muted">Weighted score, all its countries</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {offers.map(({ offer, costs }) => {
                  const overall = scoreOf(offer.offerId)?.overall;
                  return (
                    <tr key={offer.offerId}>
                      <th scope="row" className="py-2 pr-3 text-left font-bold">{offer.agencyName}</th>
                      <td className="py-2 pr-3 text-right tabular-nums">{costs.group.totalEur ? formatMoney(costs.group.totalEur, "EUR") : "Incomplete"}</td>
                      <td className="py-2 text-right tabular-nums">{overall ? formatScore(overall) : "Incomplete"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScopeBlock>
        )}
        <div className="flex flex-wrap gap-2">
          <Link href={href("/offers")} className="btn btn-secondary">
            Compare the offers and review the extracted fields →
          </Link>
          <Link href={href("/costs")} className="btn btn-secondary">
            See the cost normalisation by country →
          </Link>
          <Link href={href("/memo")} className="btn btn-secondary">
            Read the decision memo →
          </Link>
        </div>
      </section>
    </div>
  );
}
