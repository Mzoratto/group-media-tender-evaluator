import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ScoreBadge } from "@/components/award-badges";
import { compareNetworkScores, getScoring } from "@/db/queries/scoring";
import { getCostInputs } from "@/db/queries/tenders";
import { dec, formatMoney, formatScore, fxFor, offerCosts, scenarioFactor, toEur } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { PRICING_MODEL_LABELS } from "@/domain/labels";

export default async function TenderOverviewPage({ params }: PageProps<"/tenders/[id]">) {
  await connection();
  const { id } = await params;
  const [inputs, scoring] = await Promise.all([getCostInputs(id), getScoring(id)]);
  if (!inputs) notFound();
  const { tender } = inputs;
  // Score near-ties: only group-wide networks are ranked against each other; local agencies cover one country.
  const networkScores = scoring ? compareNetworkScores(scoring) : null;
  const expected = scenarioFactor(dec("0"));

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
      <dl className="grid gap-x-6 gap-y-3 rounded-lg border border-slate-200 bg-white p-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-slate-500">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="offers-heading" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="offers-heading" className="text-lg font-semibold">
            Offers received
          </h2>
          <p className="text-sm text-slate-600">Annual cost on the expected scenario, all covered countries, in EUR.</p>
        </div>
        {inputs.offers.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
            No offers received yet.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {inputs.offers.map((offer) => {
              const costs = offerCosts(inputs.plans, inputs.fx, offer.input, expected);
              const model = offer.input.termsByCountry[offer.input.countries[0]]?.pricingModel;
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
                      <dt className="text-slate-500">Pricing model</dt>
                      <dd>{model?.ok ? PRICING_MODEL_LABELS[model.value] : "Not stated"}</dd>
                    </div>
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
                        {(() => {
                          const overall = scoring?.offers.find((o) => o.offerId === offer.offerId)?.overall;
                          return overall ? <span className="font-semibold">{formatScore(overall)} / 100</span> : <span className="text-amber-800">Incomplete</span>;
                        })()}
                        <ScoreBadge
                          id={offer.offerId}
                          comparison={networkScores}
                          scoreOf={(oid) => scoring?.offers.find((o) => o.offerId === oid)?.overall ?? undefined}
                          labelOf={(oid) => inputs.offers.find((o) => o.offerId === oid)?.agencyName ?? oid}
                        />
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-xs text-slate-500">
                    Received {offer.receivedOn} · extraction {offer.extractionLabel}
                  </p>
                </article>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href={`/tenders/${tender.id}/offers`} className="inline-block text-sm font-medium underline">
            Compare the offers and review the extracted fields →
          </Link>
          <Link href={`/tenders/${tender.id}/costs`} className="inline-block text-sm font-medium underline">
            See the cost normalisation by country →
          </Link>
          <Link href={`/tenders/${tender.id}/memo`} className="inline-block text-sm font-medium underline">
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
              {inputs.countries.map((code) => {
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
