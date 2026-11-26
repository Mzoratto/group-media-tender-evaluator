import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CostCell } from "@/components/cost-cell";
import { getCostInputs } from "@/db/queries/tenders";
import {
  CHANNEL_LABELS,
  dec,
  formatCount,
  formatMoney,
  formatPct,
  formatRate,
  offerCosts,
  referencePlan,
  scenarioFactor,
} from "@/domain/calc";
import { countryName } from "@/domain/countries";

const SCENARIOS = ["low", "expected", "high"] as const;
type Scenario = (typeof SCENARIOS)[number];

export default async function CostsPage({ params, searchParams }: PageProps<"/tenders/[id]/costs">) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const scenario: Scenario = SCENARIOS.find((s) => s === query.scenario) ?? "expected";
  const inputs = await getCostInputs(id);
  if (!inputs) notFound();
  const { tender } = inputs;

  const adjustPct = { low: tender.scenarioLowPct, expected: dec("0"), high: tender.scenarioHighPct };
  const factor = scenarioFactor(adjustPct[scenario]);
  const costs = inputs.offers.map((offer) => ({ offer, costs: offerCosts(inputs.plans, inputs.fx, offer.input, factor) }));

  const scenarioLabel = (s: Scenario): string =>
    s === "expected" ? "Expected" : `${s === "low" ? "Low" : "High"} (${adjustPct[s].isPositive() ? "+" : ""}${formatPct(adjustPct[s], 0)})`;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Cost normalisation</h2>
        <p className="max-w-3xl text-sm text-slate-600">
          Every agency is priced on the same reference media plan per country: impressions = budget × channel split /
          reference CPM × 1000, then media cost = impressions × the agency&apos;s quoted CPM / 1000. Total = media cost +
          remuneration − rebates contractually passed back. Retained or undisclosed rebates are never subtracted. A
          missing CPM or fee makes the country incomplete; nothing is filled in.
        </p>
        <nav aria-label="Scenario" className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-sm">
          {SCENARIOS.map((s) => (
            <Link
              key={s}
              href={`/tenders/${tender.id}/costs?scenario=${s}`}
              aria-current={s === scenario ? "page" : undefined}
              className={`rounded px-3 py-1 ${s === scenario ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}
            >
              {scenarioLabel(s)}
            </Link>
          ))}
        </nav>
        <p className="text-xs text-slate-500">
          Scenarios scale the reference impressions. Fixed fees and retainers stay constant unless the offer states tiers.
        </p>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[960px] text-sm" aria-label="Annual cost by country">
          <thead className="bg-slate-50 text-left align-bottom text-slate-600">
            <tr>
              <th scope="col" className="sticky left-0 bg-slate-50 px-4 py-2 font-medium">
                Country · budget (local currency)
              </th>
              {inputs.offers.map((o) => (
                <th key={o.offerId} scope="col" className="px-4 py-2 font-medium">
                  <span className="block text-slate-900">{o.agencyName}</span>
                  <span className="block text-xs">Total (EUR)</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 align-top">
            {inputs.countries.map((code) => {
              const plan = inputs.plans[code];
              return (
                <tr key={code}>
                  <th scope="row" className="sticky left-0 bg-white px-4 py-3 text-left font-medium">
                    {countryName(code)}
                    <span className="block text-xs font-normal text-slate-500 tabular-nums">
                      {formatMoney(plan.budget, plan.currency)}
                    </span>
                  </th>
                  {costs.map(({ offer, costs: c }) => (
                    <td key={offer.offerId} className="px-4 py-3">
                      <CostCell cost={c.byCountry[code]} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-slate-200 bg-slate-50 align-top">
            <tr>
              <th scope="row" className="sticky left-0 bg-slate-50 px-4 py-3 text-left font-semibold">
                Group total (EUR)
              </th>
              {costs.map(({ offer, costs: c }) => (
                <td key={offer.offerId} className="px-4 py-3">
                  {c.group.totalEur ? (
                    <div className="font-semibold tabular-nums">
                      {formatMoney(c.group.totalEur, "EUR")}
                      {c.group.countryCount < inputs.countries.length && (
                        <span className="block text-xs font-normal text-slate-500">
                          {c.group.countryCount} of {inputs.countries.length} countries
                        </span>
                      )}
                    </div>
                  ) : (
                    <div>
                      <div className="font-semibold text-amber-800">
                        Incomplete ({c.group.completeCount}/{c.group.countryCount} countries)
                      </div>
                      <div className="text-xs text-slate-500">
                        Partial sum of complete countries: {formatMoney(c.group.partialEur, "EUR")}
                      </div>
                    </div>
                  )}
                  {c.group.groupLines.map((line) => (
                    <div key={line.key} className="text-xs text-slate-500">
                      incl. {line.label}: {formatMoney(line.amount, "EUR")} ({line.formula})
                    </div>
                  ))}
                  {c.excludedFromMix && (
                    <div className="text-xs text-amber-800">Fee quoted at group level only: excluded from the per-country mix.</div>
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      <section aria-labelledby="fx-heading" className="space-y-3">
        <h2 id="fx-heading" className="text-lg font-semibold">
          Exchange rates for this tender
        </h2>
        <p className="text-sm text-slate-600">Entered by the buyer. EUR amount = local amount / rate.</p>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm" aria-label="Exchange rates">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Currency</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Rate (local currency per 1 EUR)</th>
                <th scope="col" className="px-4 py-2 font-medium">Rate date</th>
                <th scope="col" className="px-4 py-2 font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inputs.fxRows.map((r) => (
                <tr key={r.currency}>
                  <th scope="row" className="px-4 py-2 text-left font-medium">{r.currency}</th>
                  <td className="px-4 py-2 text-right tabular-nums">{formatRate(r.ratePerEur)}</td>
                  <td className="px-4 py-2 tabular-nums">{r.date}</td>
                  <td className="px-4 py-2">{r.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="plan-heading" className="space-y-3">
        <h2 id="plan-heading" className="text-lg font-semibold">
          Reference media plan ({scenarioLabel(scenario).toLowerCase()})
        </h2>
        <p className="text-sm text-slate-600">
          Reference CPM = the latest-year group benchmark median for the country and channel, taken when the tender was
          created.
        </p>
        <div className="space-y-2">
          {inputs.countries.map((code, i) => {
            const plan = inputs.plans[code];
            const rows = referencePlan(plan, factor);
            return (
              <details key={code} open={i === 0} className="rounded-lg border border-slate-200 bg-white">
                <summary className="cursor-pointer px-4 py-2 font-medium">
                  {countryName(code)} · {formatMoney(plan.budget, plan.currency)} budget
                </summary>
                <div className="overflow-x-auto border-t border-slate-100">
                  <table className="w-full min-w-[720px] text-sm" aria-label={`Reference plan ${countryName(code)}`}>
                    <thead className="text-left text-slate-600">
                      <tr>
                        <th scope="col" className="px-4 py-2 font-medium">Channel</th>
                        <th scope="col" className="px-4 py-2 text-right font-medium">Split</th>
                        <th scope="col" className="px-4 py-2 text-right font-medium">Budget share ({plan.currency})</th>
                        <th scope="col" className="px-4 py-2 text-right font-medium">Reference CPM ({plan.currency})</th>
                        <th scope="col" className="px-4 py-2 text-right font-medium">Reference impressions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row) => {
                        const meta = inputs.refMeta[code][row.channel];
                        return (
                          <tr key={row.channel}>
                            <th scope="row" className="px-4 py-2 text-left font-normal">{CHANNEL_LABELS[row.channel]}</th>
                            <td className="px-4 py-2 text-right tabular-nums">{formatPct(row.splitPct)}</td>
                            <td className="px-4 py-2 text-right tabular-nums">{formatMoney(row.budgetShare, plan.currency)}</td>
                            <td className="px-4 py-2 text-right tabular-nums">
                              {row.refCpm ? formatMoney(row.refCpm, plan.currency) : "None"}
                              <span className="block text-xs text-slate-500">
                                {meta.overridden
                                  ? "Buyer override"
                                  : meta.sourceYear
                                    ? `Median ${meta.sourceYear}, n = ${meta.sampleSize}`
                                    : "Insufficient benchmark data"}
                              </span>
                            </td>
                            <td className="px-4 py-2 text-right tabular-nums">
                              {row.impressions ? formatCount(row.impressions) : "—"}
                              <span className="block text-xs text-slate-500">{row.formula}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </details>
            );
          })}
        </div>
      </section>
    </div>
  );
}
