import { notFound } from "next/navigation";
import { connection } from "next/server";
import { MixVsNetwork, NetworkBadge, networkComparison } from "@/components/award-badges";
import { CostCell } from "@/components/cost-cell";
import { CountryNote, ScopeBlock } from "@/components/scope";
import { ScenarioSwitch } from "@/components/scenario-switch";
import { CpmOverrideForm, FxRateForm } from "@/components/settings-forms";
import { getBlinding } from "@/db/queries/blinding";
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
  fxFor,
  referencePlan,
  toEur,
} from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { COST_NOTE_LABELS } from "@/domain/labels";
import { resolveScenario, scenarioOffers } from "@/lib/tender-costs";
import { getCountryView } from "@/lib/tender-country-view";
import { updateFxRate, updateReferenceCpm } from "./actions";

const CHANNEL_COLOURS = {
  tv: "bg-carbon",
  online_video: "bg-accent",
  display: "bg-ok-fg",
  paid_social: "bg-warn-fg",
  ooh: "bg-on-carbon-muted",
} as const;

export default async function CostsPage({ params, searchParams }: PageProps<"/tenders/[id]/costs">) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const [rawInputs, view, { blinder }] = await Promise.all([getCostInputs(id), getCountryView(id, query.country), getBlinding(id)]);
  if (!rawInputs) notFound();
  // Blind scoring (D53): agency names, notes and labels are blinded once here.
  const inputs = blinder.deep(rawInputs);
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
        <h2 className="text-lg font-black tracking-tight">Cost normalisation</h2>
        <p className="max-w-3xl text-sm text-muted">
          Every agency is priced on the same reference media plan per country: impressions = budget × channel split /
          reference CPM × 1000, then media cost = impressions × the agency&apos;s quoted CPM / 1000. Total = media cost +
          remuneration − rebates contractually passed back. Retained or undisclosed rebates are never subtracted. A
          missing CPM or fee makes the country incomplete; nothing is filled in.
        </p>
        <ScenarioSwitch basePath={`/tenders/${tender.id}/costs`} resolved={resolved} countryParam={view.param} />
        <p className="text-xs text-muted">
          Scenarios scale the reference impressions. Fixed fees and retainers stay constant unless the offer states tiers.
        </p>
      </div>

      <section aria-labelledby="scope-heading" className="space-y-3">
        <h2 id="scope-heading" className="text-lg font-black tracking-tight">
          Countries in scope
        </h2>
        <div className="card table-scroll">
          <table className="w-full min-w-[620px] text-sm" aria-label="Annual net media budget by country">
            <thead className="bg-subtle text-left text-muted">
              <tr>
                <th scope="col" className="label-caps px-4 py-3.5">Country</th>
                <th scope="col" className="label-caps px-4 py-3.5 text-right">Budget (local currency)</th>
                <th scope="col" className="label-caps px-4 py-3.5 text-right">Budget (EUR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {countries.map((code) => {
                const plan = inputs.plans[code];
                const eur = toEur(plan.budget, fxFor(inputs.fx, plan.currency));
                return (
                  <tr key={code}>
                    <th scope="row" className="px-4 py-3.5 text-left font-medium">
                      {countryName(code)}
                    </th>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap tabular-nums">{formatMoney(plan.budget, plan.currency)}</td>
                    <td className="px-4 py-3.5 text-right tabular-nums">
                      <div className="whitespace-nowrap">{formatMoney(eur.eur, "EUR")}</div>
                      <div className="text-xs text-muted">{eur.formula}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <ScopeBlock scope="group" active={inView !== null}>
      <section aria-labelledby="group-totals-heading" className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="group-totals-heading" className="text-base font-extrabold">
            Group totals
          </h3>
          <p className="text-xs text-muted">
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
                className={`rounded-card border bg-card p-4 ${cheapest ? "border-ok-fg ring-1 ring-ok-fg" : "border-line"}`}
              >
                <div className="text-sm font-medium">{offer.agencyName}</div>
                <div className="text-xs text-muted">
                  {allCountries
                    ? `All ${inputs.countries.length} countries`
                    : `${offer.input.countries.map(countryName).join(", ")} only`}
                </div>
                <div className="mt-2 text-lg font-extrabold tabular-nums">
                  {c.group.totalEur ? (
                    formatMoney(c.group.totalEur, "EUR")
                  ) : (
                    <span className="text-warn-fg">
                      Incomplete ({c.group.completeCount}/{c.group.countryCount} countries)
                    </span>
                  )}
                </div>
                <NetworkBadge offerId={offer.offerId} comparison={networks} labelOf={agencyOf} />
              </li>
            );
          })}
          {bestMix && (
            <li className="rounded-card border border-ask-fg bg-card p-4 ring-1 ring-ask-fg">
              <div className="text-sm font-medium">{bestMix.label}</div>
              <div className="text-xs text-muted">
                {bestMix.perCountry.map((c) => `${c.countryCode} ${c.agencyName?.split(" ")[0] ?? "none"}`).join(" · ")}
              </div>
              <div className="mt-2 text-lg font-extrabold tabular-nums">
                {bestMix.totalEur ? formatMoney(bestMix.totalEur, "EUR") : <span className="text-warn-fg">Incomplete</span>}
              </div>
              <MixVsNetwork saving={saving} againstLabel={savingAgainst?.label} tolerancePct={tender.nearTieTolerancePct} />
            </li>
          )}
        </ul>
        <p className="text-xs text-muted">
          Local agencies cover one country, so compare them country by country in the table below.
        </p>
      </section>
      </ScopeBlock>

      <div className="card table-scroll">
        <table className="w-full min-w-[960px] text-sm" aria-label="Annual cost by country">
          <thead className="bg-subtle text-left align-bottom text-muted">
            <tr>
              <th scope="col" className="label-caps sticky left-0 bg-subtle px-4 py-3.5">
                Country · budget (local currency)
              </th>
              {shownCosts.map(({ offer: o, notes }) => (
                <th key={o.offerId} id={`cost-${o.offerId}`} scope="col" className="label-caps scroll-mt-4 px-4 py-3.5">
                  <span className="block text-sm normal-case tracking-normal text-ink">{o.agencyName}</span>
                  <span className="block">Total (EUR)</span>
                  {[...notes.entries()].map(([kind, count]) => {
                    const meta = COST_NOTE_LABELS[kind];
                    const share = count < o.input.countries.length ? ` (${count} of ${o.input.countries.length} countries)` : "";
                    return (
                      <span
                        key={kind}
                        className={`pill mt-1 flex w-fit ${meta?.flag ? "pill-warn" : "pill-ask"}`}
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
          <tbody className="divide-y divide-line align-top">
            {countries.map((code) => {
              const plan = inputs.plans[code];
              return (
                <tr key={code}>
                  <th scope="row" className="sticky left-0 bg-card px-4 py-3.5 text-left font-medium">
                    {countryName(code)}
                    <span className="block text-xs font-normal text-muted tabular-nums">
                      {formatMoney(plan.budget, plan.currency)}
                    </span>
                  </th>
                  {shownCosts.map(({ offer, costs: c }) => (
                    <td key={offer.offerId} className="px-4 py-3.5">
                      <CostCell cost={c.byCountry[code]} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-line bg-subtle align-top" data-scope={inView ? "group" : undefined}>
            <tr>
              <th scope="row" className="sticky left-0 bg-subtle px-4 py-3.5 text-left font-extrabold">
                Group total (EUR)
                {inView && <span className="label-caps block text-muted">Group level · all its countries</span>}
              </th>
              {shownCosts.map(({ offer, costs: c }) => (
                <td key={offer.offerId} className="px-4 py-3.5">
                  {c.group.totalEur ? (
                    <div className="font-extrabold tabular-nums">
                      {formatMoney(c.group.totalEur, "EUR")}
                      {c.group.countryCount < inputs.countries.length && (
                        <span className="block text-xs font-normal text-muted">
                          {c.group.countryCount} of {inputs.countries.length} countries
                        </span>
                      )}
                    </div>
                  ) : (
                    <div>
                      <div className="font-extrabold text-warn-fg">
                        Incomplete ({c.group.completeCount}/{c.group.countryCount} countries)
                      </div>
                      <div className="text-xs text-muted">
                        Partial sum of complete countries: {formatMoney(c.group.partialEur, "EUR")}
                      </div>
                    </div>
                  )}
                  {c.group.groupLines.map((line) => (
                    <div key={line.key} className="text-xs text-muted">
                      incl. {line.label}: {formatMoney(line.amount, "EUR")} ({line.formula})
                    </div>
                  ))}
                  {c.excludedFromMix && (
                    <div className="text-xs text-warn-fg">Fee quoted at group level only: excluded from the per-country mix.</div>
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      <ScopeBlock scope="tender" active={inView !== null}>
      <section aria-labelledby="fx-heading" className="space-y-3">
        <h2 id="fx-heading" className="text-lg font-black tracking-tight">
          Exchange rates for this tender
        </h2>
        <p className="text-sm text-muted">
          Entered by the buyer. EUR amount = local amount / rate. Changes are saved under the name in the header and
          recorded in the audit log.
        </p>
        <div className="card space-y-4 p-4">
          {inputs.fxRows.map((r) =>
            r.currency === "EUR" ? (
              <p key={r.currency} className="text-sm text-muted">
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
        <h2 id="plan-heading" className="text-lg font-black tracking-tight">
          Reference media plan ({resolved.labels[resolved.scenario].toLowerCase()})
        </h2>
        <p className="text-sm text-muted">
          Reference CPM = the latest-year group benchmark median for the country and channel, taken when the tender was
          created. The buyer can override a value; overrides are recorded in the audit log.
        </p>
        <div className="card space-y-2 p-4">
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Channel colours">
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
              <details key={code} open={i === 0} className="card">
                <summary className="cursor-pointer px-4 py-3 font-medium">
                  {countryName(code)} · {formatMoney(plan.budget, plan.currency)} budget
                </summary>
                <div className="table-scroll border-t border-line">
                  <table className="w-full min-w-[720px] text-sm" aria-label={`Reference plan ${countryName(code)}`}>
                    <thead className="bg-subtle text-left text-muted">
                      <tr>
                        <th scope="col" className="label-caps px-4 py-3.5">Channel</th>
                        <th scope="col" className="label-caps px-4 py-3.5 text-right">Split</th>
                        <th scope="col" className="label-caps px-4 py-3.5 text-right">Budget share ({plan.currency})</th>
                        <th scope="col" className="label-caps px-4 py-3.5 text-right">Reference CPM ({plan.currency})</th>
                        <th scope="col" className="label-caps px-4 py-3.5 text-right">Reference impressions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {rows.map((row) => {
                        const meta = inputs.refMeta[code][row.channel];
                        return (
                          <tr key={row.channel}>
                            <th scope="row" className="px-4 py-3.5 text-left font-normal">{CHANNEL_LABELS[row.channel]}</th>
                            <td className="px-4 py-3.5 text-right tabular-nums">{formatPct(row.splitPct)}</td>
                            <td className="px-4 py-3.5 text-right tabular-nums">{formatMoney(row.budgetShare, plan.currency)}</td>
                            <td className="px-4 py-3.5 text-right tabular-nums">
                              {row.refCpm ? formatMoney(row.refCpm, plan.currency) : "None"}
                              <span className="block text-xs text-muted">
                                {meta.overridden
                                  ? "Buyer override"
                                  : meta.sourceYear
                                    ? `Median ${meta.sourceYear}, n = ${meta.sampleSize}`
                                    : `Insufficient benchmark (n = ${meta.sampleSize}): enter a reference CPM`}
                              </span>
                              <details className="text-xs">
                                <summary className="cursor-pointer text-muted hover:text-ink">Override</summary>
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
                            <td className="px-4 py-3.5 text-right tabular-nums">
                              {row.impressions ? formatCount(row.impressions) : "—"}
                              <span className="block text-xs text-muted">{row.formula}</span>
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
