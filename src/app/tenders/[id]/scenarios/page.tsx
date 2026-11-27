import { notFound } from "next/navigation";
import { connection } from "next/server";
import { MixVsNetwork, NetworkBadge, networkComparison, RunnerUpNote, ScoreBadge } from "@/components/award-badges";
import { CountryNote, ScopeBlock } from "@/components/scope";
import { LocalAndEur } from "@/components/local-and-eur";
import { ScenarioSwitch } from "@/components/scenario-switch";
import { CoordinationCostForm, NearTieToleranceForm, ScenarioPctForm } from "@/components/settings-forms";
import { compareAwardOptions, getScoring, optionIdOf, scoreOfScenario } from "@/db/queries/scoring";
import { getCostInputs } from "@/db/queries/tenders";
import { awardScenarios, bestMixSaving, formatMoney, formatScore } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { resolveScenario, scenarioOffers } from "@/lib/tender-costs";
import { getCountryView } from "@/lib/tender-country-view";
import { updateCoordinationCost, updateNearTieTolerance, updateScenarioPercentages } from "./actions";

export default async function ScenariosPage({ params, searchParams }: PageProps<"/tenders/[id]/scenarios">) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const [inputs, scoring, view] = await Promise.all([getCostInputs(id), getScoring(id), getCountryView(id, query.country)]);
  if (!inputs) notFound();
  const { tender } = inputs;
  const resolved = resolveScenario(query.scenario, tender);
  const inView = view.country;
  const countries = inView ? [inView] : inputs.countries;

  const offers = scenarioOffers(inputs, resolved.factor);
  const results = awardScenarios(offers, inputs.countries, tender.coordinationCostEur);
  // A country row in a country view shows the chosen offer's own country cost: local currency, EUR and rate.
  const countryCostOf = (offerId: string | null, code: string) => (offerId ? offers.find((o) => o.offerId === offerId)?.costs.byCountry[code] : undefined);
  const saving = bestMixSaving(results);
  const cheapest = results.find((r) => r.offerId === saving?.cheapestNetworkOfferId);
  const networks = networkComparison(results, tender.nearTieTolerancePct);
  const labelOf = (offerId: string): string => results.find((r) => r.offerId === offerId)?.label ?? offerId;
  const auditHref = `/audit?tender=${tender.id}`;
  const byScore = scoring ? compareAwardOptions(results, scoring) : null;
  const optionLabel = (optionId: string): string => results.find((r) => optionIdOf(r) === optionId)?.label ?? optionId;
  const optionScore = (optionId: string) => {
    const r = results.find((x) => optionIdOf(x) === optionId);
    return r && scoring ? (scoreOfScenario(r, scoring) ?? undefined) : undefined;
  };

  return (
    <div className="space-y-8">
      <CountryNote note={view.note} />
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Award scenarios</h2>
        <p className="max-w-3xl text-sm text-slate-600">
          Each group-wide network alone, and the best mix: in every country, the lowest-cost complete offer from any agency,
          plus a coordination cost for each additional agency.
        </p>
        <ScenarioSwitch basePath={`/tenders/${tender.id}/scenarios`} resolved={resolved} countryParam={view.param} />
        <ul className="space-y-1 rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
          <li>The best mix is chosen on cost only.</li>
          <li>The coordination cost changes the best-mix total only, not the score.</li>
        </ul>
      </div>

      <ScopeBlock scope="group" active={inView !== null}>
      <section aria-labelledby="scenario-totals-heading" className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="scenario-totals-heading" className="text-base font-semibold">
            Scenario totals
          </h3>
          <p className="text-xs text-slate-600">{resolved.name} · annual cost for all {inputs.countries.length} countries, in EUR</p>
        </div>
        <ul className="grid gap-3 md:grid-cols-3">
          {results.map((r) => {
            const isCheapest = networks?.kind === "clear" && r.offerId === networks.bestId;
            const isMix = r.kind === "best_mix";
            return (
              <li
                key={r.label}
                className={`rounded-lg border bg-white p-4 ${
                  isMix ? "border-indigo-500 ring-1 ring-indigo-500" : isCheapest ? "border-emerald-500" : "border-slate-200"
                }`}
              >
                <div className="text-sm font-medium">{r.label}</div>
                <div className="text-xs text-slate-500">
                  {isMix ? r.agencies.join(", ") : `One agency for all ${inputs.countries.length} countries`}
                </div>
                <div className="mt-2 text-lg font-semibold tabular-nums">
                  {r.totalEur ? (
                    formatMoney(r.totalEur, "EUR")
                  ) : (
                    <span className="text-amber-800">
                      Incomplete: {r.perCountry.filter((c) => c.status === "incomplete").map((c) => c.countryCode).join(", ")}
                    </span>
                  )}
                </div>
                {isMix && !r.coordinationCostEur.isZero() && (
                  <div className="text-xs text-slate-600">
                    incl. coordination cost {formatMoney(r.coordinationCostEur, "EUR")} ({r.agencies.length - 1} ×{" "}
                    {formatMoney(tender.coordinationCostEur, "EUR")})
                  </div>
                )}
                {isMix && <MixVsNetwork saving={saving} againstLabel={cheapest?.label} tolerancePct={tender.nearTieTolerancePct} />}
                {scoring && (
                  <div className="mt-2 border-t border-slate-100 pt-2 text-sm">
                    Score:{" "}
                    {(() => {
                      const s = scoreOfScenario(r, scoring);
                      return s ? <span className="font-semibold tabular-nums">{formatScore(s)} / 100</span> : <span className="text-amber-800">incomplete</span>;
                    })()}
                    <span className="block text-xs text-slate-500">Budget-weighted over the countries; price scores on the expected scenario</span>
                    <ScoreBadge id={optionIdOf(r)} comparison={byScore} scoreOf={optionScore} labelOf={optionLabel} />
                  </div>
                )}
                {r.offerId && <NetworkBadge offerId={r.offerId} comparison={networks} labelOf={labelOf} />}
              </li>
            );
          })}
        </ul>
      </section>
      </ScopeBlock>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[720px] text-sm" aria-label="Scenarios by country">
          <thead className="bg-slate-50 text-left align-bottom text-slate-600">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">
                Country
              </th>
              {results.map((r) => (
                <th key={r.label} scope="col" className="px-4 py-2 font-medium">
                  <span className="block text-slate-900">{r.label}</span>
                  <span className="block text-xs">Total (EUR)</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 align-top">
            {countries.map((code) => (
              <tr key={code}>
                <th scope="row" className="px-4 py-2 text-left font-medium">
                  {countryName(code)}
                </th>
                {results.map((r) => {
                  const c = r.perCountry.find((x) => x.countryCode === code);
                  if (!c) return <td key={r.label} className="px-4 py-2 text-slate-500">Not offered</td>;
                  return (
                    <td key={r.label} className="px-4 py-2 tabular-nums">
                      {inView ? (
                        <LocalAndEur cost={countryCostOf(c.offerId, code)} />
                      ) : c.totalEur ? (
                        formatMoney(c.totalEur, "EUR")
                      ) : (
                        <span className="text-amber-800">Incomplete</span>
                      )}
                      {r.kind === "best_mix" && c.agencyName && c.totalEur && (
                        <span className="block text-xs text-slate-500">
                          {c.agencyName}
                          {c.tie ? " (tie, chosen by name)" : ""}
                          {c.runnerUp && (
                            <RunnerUpNote winnerTotal={c.totalEur} runnerUp={c.runnerUp} tolerancePct={tender.nearTieTolerancePct} />
                          )}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-slate-200 bg-slate-50 align-top" data-scope={inView ? "group" : undefined}>
            <tr>
              <th scope="row" className="px-4 py-2 text-left font-medium">
                Coordination cost (EUR)
                {inView && <span className="block text-xs font-normal uppercase tracking-wide text-slate-500">Group level</span>}
              </th>
              {results.map((r) => (
                <td key={r.label} className="px-4 py-2 tabular-nums">
                  {formatMoney(r.coordinationCostEur, "EUR")}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row" className="px-4 py-2 text-left font-semibold">
                Group total (EUR)
                {inView && <span className="block text-xs font-normal uppercase tracking-wide text-slate-500">Group level · all countries</span>}
              </th>
              {results.map((r) => (
                <td key={r.label} className="px-4 py-2 font-semibold tabular-nums">
                  {r.totalEur ? formatMoney(r.totalEur, "EUR") : <span className="text-amber-800">Incomplete</span>}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      <ScopeBlock scope="tender" active={inView !== null}>
      <section aria-labelledby="settings-heading" className="space-y-3">
        <h3 id="settings-heading" className="text-base font-semibold">
          Scenario settings
        </h3>
        <p className="text-sm text-slate-600">Changes are saved under the name in the header and recorded in the audit log.</p>
        <div className="grid gap-6 rounded-lg border border-slate-200 bg-white p-4 md:grid-cols-3">
          <CoordinationCostForm
            action={updateCoordinationCost.bind(null, tender.id)}
            value={tender.coordinationCostEur.toFixed(2)}
            auditHref={auditHref}
          />
          <ScenarioPctForm
            action={updateScenarioPercentages.bind(null, tender.id)}
            low={tender.scenarioLowPct.toFixed(2)}
            high={tender.scenarioHighPct.toFixed(2)}
            auditHref={auditHref}
          />
          <NearTieToleranceForm
            action={updateNearTieTolerance.bind(null, tender.id)}
            value={tender.nearTieTolerancePct.toFixed(2)}
            auditHref={auditHref}
          />
        </div>
      </section>
      </ScopeBlock>
    </div>
  );
}
