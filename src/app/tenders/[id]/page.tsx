import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ScoreBadge } from "@/components/award-badges";
import { CountryNote, ScopeBlock } from "@/components/scope";
import { LocalAndEur } from "@/components/local-and-eur";
import { getOfferComparison } from "@/db/queries/offers";
import { compareNetworkScores, getScoring } from "@/db/queries/scoring";
import { getCostInputs } from "@/db/queries/tenders";
import { dec, formatMoney, formatScore, fxFor, offerCosts, scenarioFactor, toEur } from "@/domain/calc";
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
  const countries = inView ? [inView] : inputs.countries;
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
        <dl className="grid gap-x-6 gap-y-3 rounded-lg border border-slate-200 bg-white p-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </ScopeBlock>

      <section aria-labelledby="offers-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="offers-heading" className="text-lg font-semibold">
            Offers received
          </h2>
          <p className="text-sm text-slate-600">
            {inView ? `Annual cost in ${countryName(inView)} on the expected scenario.` : "Annual cost on the expected scenario, all covered countries, in EUR."}
          </p>
        </div>
        {offers.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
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
                <article key={offer.offerId} className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="font-semibold">{offer.agencyName}</h3>
                  <p className="text-sm text-slate-600">
                    {offer.agencyScope === "group"
                      ? "Group-wide network"
                      : `Local agency · ${countryName(offer.homeCountry ?? "")}`}
                  </p>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div>
                      <dt className="text-slate-500">Pricing</dt>
                      <dd className="font-medium">{headline}</dd>
                    </div>
                    {inView ? (
                      <>
                        <div>
                          <dt className="text-slate-500">Expected annual cost in {countryName(inView)}</dt>
                          <dd className="text-lg">
                            <LocalAndEur cost={costs.byCountry[inView]} />
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Weighted score in {countryName(inView)}</dt>
                          <dd className="tabular-nums">
                            {countryScore ? <span className="font-semibold">{formatScore(countryScore)} / 100</span> : <span className="text-amber-800">Incomplete</span>}
                          </dd>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <dt className="text-slate-500">Countries</dt>
                          <dd>{offer.input.countries.join(", ")}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Expected annual cost (EUR)</dt>
                          <dd className="text-lg font-semibold tabular-nums">
                            {costs.group.totalEur ? (
                              formatMoney(costs.group.totalEur, "EUR")
                            ) : (
                              <span className="text-amber-800">
                                Incomplete ({costs.group.completeCount}/{costs.group.countryCount} countries)
                              </span>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Weighted score (budget-weighted over its countries)</dt>
                          <dd className="tabular-nums">
                            {overall ? <span className="font-semibold">{formatScore(overall)} / 100</span> : <span className="text-amber-800">Incomplete</span>}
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
                  <p className="mt-3 text-xs text-slate-500">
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
              <thead className="text-left text-slate-600">
                <tr>
                  <th scope="col" className="py-1 pr-3 font-medium">Offer</th>
                  <th scope="col" className="py-1 pr-3 text-right font-medium">Expected annual cost, all its countries (EUR)</th>
                  <th scope="col" className="py-1 text-right font-medium">Weighted score, all its countries</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {offers.map(({ offer, costs }) => {
                  const overall = scoreOf(offer.offerId)?.overall;
                  return (
                    <tr key={offer.offerId}>
                      <th scope="row" className="py-1 pr-3 text-left font-medium">{offer.agencyName}</th>
                      <td className="py-1 pr-3 text-right tabular-nums">{costs.group.totalEur ? formatMoney(costs.group.totalEur, "EUR") : "Incomplete"}</td>
                      <td className="py-1 text-right tabular-nums">{overall ? formatScore(overall) : "Incomplete"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScopeBlock>
        )}
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href={href("/offers")} className="inline-block text-sm font-medium underline">
            Compare the offers and review the extracted fields →
          </Link>
          <Link href={href("/costs")} className="inline-block text-sm font-medium underline">
            See the cost normalisation by country →
          </Link>
          <Link href={href("/memo")} className="inline-block text-sm font-medium underline">
            Read the decision memo →
          </Link>
        </div>
      </section>

      <section aria-labelledby="scope-heading" className="space-y-3">
        <h2 id="scope-heading" className="text-lg font-semibold">
          Countries in scope
        </h2>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm" aria-label="Annual net media budget by country">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Country</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Budget (local currency)</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Budget (EUR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {countries.map((code) => {
                const plan = inputs.plans[code];
                const eur = toEur(plan.budget, fxFor(inputs.fx, plan.currency));
                return (
                  <tr key={code}>
                    <th scope="row" className="px-4 py-2 text-left font-medium">
                      {countryName(code)}
                    </th>
                    <td className="px-4 py-2 text-right tabular-nums">{formatMoney(plan.budget, plan.currency)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <div>{formatMoney(eur.eur, "EUR")}</div>
                      <div className="text-xs text-slate-500">{eur.formula}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
