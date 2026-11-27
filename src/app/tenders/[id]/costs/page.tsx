import { notFound } from "next/navigation";
import { connection } from "next/server";
import { MixVsNetwork, NetworkBadge, networkComparison } from "@/components/award-badges";
import { CostCell } from "@/components/cost-cell";
import { CountryNote, ScopeBlock } from "@/components/scope";
import { ScenarioSwitch } from "@/components/scenario-switch";
import { CpmOverrideForm, FxRateForm } from "@/components/settings-forms";
import { getCostInputs } from "@/db/queries/tenders";
import {
  awardScenarios,
  bestMixSaving,
  CHANNEL_LABELS,
  CHANNELS,
  formatCount,
  formatMoney,
  formatPct,
  formatRate,
  referencePlan,
} from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { COST_NOTE_LABELS } from "@/domain/labels";
import { resolveScenario, scenarioOffers } from "@/lib/tender-costs";
import { getCountryView } from "@/lib/tender-country-view";
import { updateFxRate, updateReferenceCpm } from "./actions";

const CHANNEL_COLOURS = {
  tv: "bg-indigo-500",
  online_video: "bg-sky-500",
  display: "bg-amber-500",
  paid_social: "bg-emerald-500",
  ooh: "bg-rose-500",
} as const;

export default async function CostsPage({ params, searchParams }: PageProps<"/tenders/[id]/costs">) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const [inputs, view] = await Promise.all([getCostInputs(id), getCountryView(id, query.country)]);
  if (!inputs) notFound();
  const { tender } = inputs;
  const resolved = resolveScenario(query.scenario, tender);
  const auditHref = `/audit?tender=${tender.id}`;
  const inView = view.country;
  // Country view (D41, D45): one country's row and plan; group totals stay ("Group level"), FX settings are the tender's ("Whole tender").
  const countries = inView ? [inView] : inputs.countries;

  const offersForScenario = scenarioOffers(inputs, resolved.factor);
  const costs = offersForScenario.map(({ costs: c }, i) => {
    const offer = inputs.offers[i];
    // Notes stated once per offer (column header), with how many of its countries they apply to.
    const notes = new Map<string, number>();
    for (const country of Object.values(c.byCountry)) {
      for (const n of country.notes) notes.set(n.kind, (notes.get(n.kind) ?? 0) + 1);
    }
    return { offer, costs: c, notes };
  });
  const shownCosts = inView ? costs.filter(({ offer }) => offer.input.countries.includes(inView)) : costs;
  const results = awardScenarios(offersForScenario, inputs.countries, tender.coordinationCostEur);
  const networks = networkComparison(results, tender.nearTieTolerancePct);
  const bestMix = results.find((r) => r.kind === "best_mix");
  const saving = bestMixSaving(results);
  const savingAgainst = results.find((r) => r.offerId === saving?.cheapestNetworkOfferId);
  const agencyOf = (offerId: string): string => inputs.offers.find((o) => o.offerId === offerId)?.agencyName ?? offerId;

  return (
    <div className="space-y-8">
      <CountryNote note={view.note} />
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Cost normalisation</h2>
        <p className="max-w-3xl text-sm text-slate-600">
          Every agency is priced on the same reference media plan per country: impressions = budget × channel split /
          reference CPM × 1000, then media cost = impressions × the agency&apos;s quoted CPM / 1000. Total = media cost +
          remuneration − rebates contractually passed back. Retained or undisclosed rebates are never subtracted. A
          missing CPM or fee makes the country incomplete; nothing is filled in.
        </p>
        <ScenarioSwitch basePath={`/tenders/${tender.id}/costs`} resolved={resolved} countryParam={view.param} />
        <p className="text-xs text-slate-500">
          Scenarios scale the reference impressions. Fixed fees and retainers stay constant unless the offer states tiers.
        </p>
      </div>

      <ScopeBlock scope="group" active={inView !== null}>
      <section aria-labelledby="group-totals-heading" className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="group-totals-heading" className="text-base font-semibold">
            Group totals
          </h3>
          <p className="text-xs text-slate-600">
            {resolved.name} · annual cost of each offer across the countries it covers, in EUR · near-tie tolerance{" "}
            {formatPct(tender.nearTieTolerancePct, 2)}
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {costs.map(({ offer, costs: c }) => {
            const cheapest = networks?.kind === "clear" && offer.offerId === networks.bestId;
            const allCountries = offer.input.countries.length === inputs.countries.length;
            return (
              <li
                key={offer.offerId}
                className={`rounded-lg border bg-white p-4 ${cheapest ? "border-emerald-500 ring-1 ring-emerald-500" : "border-slate-200"}`}
              >
                <div className="text-sm font-medium">{offer.agencyName}</div>
                <div className="text-xs text-slate-500">
                  {allCountries
                    ? `All ${inputs.countries.length} countries`
                    : `${offer.input.countries.map(countryName).join(", ")} only`}
                </div>
                <div className="mt-2 text-lg font-semibold tabular-nums">
                  {c.group.totalEur ? (
                    formatMoney(c.group.totalEur, "EUR")
                  ) : (
                    <span className="text-amber-800">
                      Incomplete ({c.group.completeCount}/{c.group.countryCount} countries)
                    </span>
                  )}
                </div>
                <NetworkBadge offerId={offer.offerId} comparison={networks} labelOf={agencyOf} />
              </li>
            );
          })}
          {bestMix && (
            <li className="rounded-lg border border-indigo-500 bg-white p-4 ring-1 ring-indigo-500">
              <div className="text-sm font-medium">{bestMix.label}</div>
              <div className="text-xs text-slate-500">
                {bestMix.perCountry.map((c) => `${c.countryCode} ${c.agencyName?.split(" ")[0] ?? "none"}`).join(" · ")}
              </div>
              <div className="mt-2 text-lg font-semibold tabular-nums">
                {bestMix.totalEur ? formatMoney(bestMix.totalEur, "EUR") : <span className="text-amber-800">Incomplete</span>}
              </div>
              <MixVsNetwork saving={saving} againstLabel={savingAgainst?.label} tolerancePct={tender.nearTieTolerancePct} />
            </li>
          )}
        </ul>
        <p className="text-xs text-slate-500">
          Local agencies cover one country, so compare them country by country in the table below.
        </p>
      </section>
      </ScopeBlock>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[960px] text-sm" aria-label="Annual cost by country">
          <thead className="bg-slate-50 text-left align-bottom text-slate-600">
            <tr>
              <th scope="col" className="sticky left-0 bg-slate-50 px-4 py-2 font-medium">
                Country · budget (local currency)
              </th>
              {shownCosts.map(({ offer: o, notes }) => (
                <th key={o.offerId} scope="col" className="px-4 py-2 font-medium">
                  <span className="block text-slate-900">{o.agencyName}</span>
                  <span className="block text-xs">Total (EUR)</span>
                  {[...notes.entries()].map(([kind, count]) => {
                    const meta = COST_NOTE_LABELS[kind];
                    const share = count < o.input.countries.length ? ` (${count} of ${o.input.countries.length} countries)` : "";
                    return (
                      <span
                        key={kind}
                        className={`mt-1 block w-fit rounded-full px-2 py-0.5 text-xs font-medium ${
                          meta?.flag ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {meta?.label ?? kind}
                        {meta?.flag ? " (flagged)" : ""}
                        {share}
                      </span>
                    );
                  })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 align-top">
            {countries.map((code) => {
              const plan = inputs.plans[code];
              return (
                <tr key={code}>
                  <th scope="row" className="sticky left-0 bg-white px-4 py-3 text-left font-medium">
                    {countryName(code)}
                    <span className="block text-xs font-normal text-slate-500 tabular-nums">
                      {formatMoney(plan.budget, plan.currency)}
                    </span>
                  </th>
                  {shownCosts.map(({ offer, costs: c }) => (
                    <td key={offer.offerId} className="px-4 py-3">
                      <CostCell cost={c.byCountry[code]} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-slate-200 bg-slate-50 align-top" data-scope={inView ? "group" : undefined}>
            <tr>
              <th scope="row" className="sticky left-0 bg-slate-50 px-4 py-3 text-left font-semibold">
                Group total (EUR)
                {inView && <span className="block text-xs font-normal uppercase tracking-wide text-slate-500">Group level · all its countries</span>}
              </th>
              {shownCosts.map(({ offer, costs: c }) => (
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

      <ScopeBlock scope="tender" active={inView !== null}>
      <section aria-labelledby="fx-heading" className="space-y-3">
        <h2 id="fx-heading" className="text-lg font-semibold">
          Exchange rates for this tender
        </h2>
        <p className="text-sm text-slate-600">
          Entered by the buyer. EUR amount = local amount / rate. Changes are saved under the name in the header and
          recorded in the audit log.
        </p>
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4">
          {inputs.fxRows.map((r) =>
            r.currency === "EUR" ? (
              <p key={r.currency} className="text-sm text-slate-600">
                EUR: rate {formatRate(r.ratePerEur)} (the reporting currency, not editable).
              </p>
            ) : (
              <FxRateForm
                key={r.currency}
                action={updateFxRate.bind(null, tender.id, r.currency)}
                currency={r.currency}
                rate={formatRate(r.ratePerEur)}
                date={r.date}
                source={r.source}
                auditHref={auditHref}
              />
            ),
          )}
        </div>
      </section>
      </ScopeBlock>

      <section aria-labelledby="plan-heading" className="space-y-3">
        <h2 id="plan-heading" className="text-lg font-semibold">
          Reference media plan ({resolved.labels[resolved.scenario].toLowerCase()})
        </h2>
        <p className="text-sm text-slate-600">
          Reference CPM = the latest-year group benchmark median for the country and channel, taken when the tender was
          created. The buyer can override a value; overrides are recorded in the audit log.
        </p>
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Channel colours">
            {CHANNELS.map((ch) => (
              <li key={ch} className="inline-flex items-center gap-1.5">
                <span aria-hidden className={`size-2.5 rounded-full ${CHANNEL_COLOURS[ch]}`} />
                {CHANNEL_LABELS[ch]}
              </li>
            ))}
          </ul>
          {countries.map((code) => {
            const split = inputs.plans[code].splitPct;
            const description = CHANNELS.map((ch) => `${CHANNEL_LABELS[ch]} ${formatPct(split[ch])}`).join(", ");
            return (
              <div key={code} className="grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-3 text-sm">
                <span className="truncate">{countryName(code)}</span>
                <div
                  role="img"
                  aria-label={`${countryName(code)} channel split: ${description}`}
                  title={description}
                  className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
                >
                  {CHANNELS.filter((ch) => !split[ch].isZero()).map((ch) => (
                    <span key={ch} className={CHANNEL_COLOURS[ch]} style={{ width: `${split[ch].toString()}%` }} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="space-y-2">
          {countries.map((code, i) => {
            const plan = inputs.plans[code];
            const rows = referencePlan(plan, resolved.factor);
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
                              <details className="text-xs">
                                <summary className="cursor-pointer text-slate-600 hover:text-slate-900">Override</summary>
                                <CpmOverrideForm
                                  key={row.channel}
                                  action={updateReferenceCpm.bind(null, tender.id, code, row.channel)}
                                  label={`${countryName(code)} ${CHANNEL_LABELS[row.channel]} reference CPM (${plan.currency})`}
                                  value={row.refCpm?.toFixed(2) ?? ""}
                                  overridden={meta.overridden}
                                  auditHref={auditHref}
                                />
                              </details>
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
