import Link from "next/link";
import type Decimal from "decimal.js";
import type { Report } from "@/db/queries/report";
import { dec, DEADLINE_BUCKETS, formatCalendarDate, formatMoney, formatPct } from "@/domain/calc";
import { BUCKET_LABELS } from "@/domain/contracts";
import { countryName } from "@/domain/countries";
import type { SpendRow } from "@/domain/report";
import { withCountry } from "@/lib/country-view";
import { ScopeBlock } from "./scope";

// The dashboard's and the report's sections (slice 11), one set of components for both. Charts are horizontal bars
// in the design tokens, labelled directly (name and amount on every bar, so colour is never the only cue), each with
// its table beside it. Every figure links to the page it comes from. Sections never add baseline savings and
// negotiation savings together, and never total negotiation savings across competing agencies (D63).

type Ctx = { report: Report; countryParam: string | null };

// In print, short sections stay on one page; a `long` one (spend, longer than a page) may break, but only between its
// charts and tables. Each section repeats the demo label: margin boxes (@page @bottom-center) did not render in
// Chrome's PDF.
function Section({ id, title, intro, long = false, children }: { id: string; title: string; intro?: string; long?: boolean; children: React.ReactNode }) {
  return (
    // min-w-0: inside a grid a card would otherwise widen to its widest table instead of letting it scroll.
    <section aria-labelledby={id} className={`card min-w-0 space-y-4 p-5 print:border-0 print:p-0 ${long ? "" : "print:break-inside-avoid"}`}>
      <div className="space-y-1 print:break-inside-avoid print:break-after-avoid">
        <p className="label-caps hidden text-muted print:block">Demo with fictional data</p>
        <h2 id={id} className="text-lg font-black tracking-tight">
          {title}
        </h2>
        {intro && <p className="max-w-3xl text-sm text-muted">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-control border border-dashed border-input-line bg-subtle p-4 text-sm text-muted">{children}</p>;
}

type Bar = { key: string; label: string; value: Decimal; display: string; sub?: string; href: string };

/** Bars scaled to the largest value; the label and the amount are written on every bar's row. */
function BarChart({ bars, label }: { bars: Bar[]; label: string }) {
  const max = bars.reduce((m, b) => (b.value.greaterThan(m) ? b.value : m), bars[0]?.value);
  return (
    <ul aria-label={label} className="space-y-2.5 print:break-inside-avoid">
      {bars.map((b) => {
        const pct = max && !max.isZero() ? Math.max(1, b.value.dividedBy(max).times(100).toNumber()) : 0;
        return (
          <li key={b.key} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
            <Link href={b.href} className="truncate text-sm font-bold underline-offset-2 hover:underline">
              {b.label}
            </Link>
            <div className="min-w-0 space-y-1">
              <div aria-hidden className="h-3 rounded-full bg-subtle">
                <div className="h-3 rounded-full bg-carbon print:border print:border-ink" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-xs tabular-nums">
                <span className="font-extrabold">{b.display}</span>
                {b.sub && <span className="text-muted"> · {b.sub}</span>}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** On screen the table is one click away; in print (the PDF) it is printed open, since a closed <details> prints nothing. */
function TableToggle({ children }: { children: React.ReactNode }) {
  return (
    <>
      <details className="print:hidden">
        <summary className="cursor-pointer text-sm font-bold underline-offset-2 hover:underline">Show as table</summary>
        <div className="table-scroll mt-3 rounded-control border border-line">{children}</div>
      </details>
      <div className="hidden rounded-control border border-line print:block print:break-inside-avoid">{children}</div>
    </>
  );
}

const th = "label-caps px-3 py-2 text-left text-muted";
const thNum = "label-caps px-3 py-2 text-right text-muted";
const td = "px-3 py-2";
const tdNum = "px-3 py-2 text-right tabular-nums";

const localText = (r: SpendRow) => r.local.map((l) => formatMoney(l.amount, l.currency)).join(" + ");

function SpendTable({ rows, by, total }: { rows: SpendRow[]; by: string; total: Report["spendTotal"] }) {
  return (
    <table className="w-full min-w-[520px] text-sm">
      <caption className="sr-only">Annual contracted value by {by.toLowerCase()}</caption>
      <thead className="bg-subtle">
        <tr>
          <th scope="col" className={th}>
            {by}
          </th>
          <th scope="col" className={thNum}>
            Contracts
          </th>
          <th scope="col" className={thNum}>
            Annual value (local currency)
          </th>
          <th scope="col" className={thNum}>
            Annual value (EUR)
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row" className={`${td} text-left font-bold`}>
              {r.label}
            </th>
            <td className={tdNum}>{r.count}</td>
            <td className={tdNum}>{localText(r)}</td>
            <td className={tdNum}>{formatMoney(r.eur, "EUR")}</td>
          </tr>
        ))}
      </tbody>
      <tfoot className="border-t border-line font-extrabold">
        <tr>
          <th scope="row" className={`${td} text-left`}>
            Total
          </th>
          <td className={tdNum}>{total.count}</td>
          <td className={tdNum}>—</td>
          <td className={tdNum}>{formatMoney(total.eur, "EUR")}</td>
        </tr>
      </tfoot>
    </table>
  );
}

export function SpendSection({ report, countryParam }: Ctx) {
  const contractsHref = (country?: string) => withCountry("/contracts", country ?? countryParam);
  const intro = report.scope.period
    ? "Annual value of the signed contracts active at any point in the period, not split by days. Each contract converts at the rate stored with it."
    : "Annual value of the signed contracts running today. Each contract converts at the rate stored with it.";
  return (
    <Section id="spend" title="Spend from signed contracts" intro={intro} long>
      {report.contracts.length === 0 ? (
        <Empty>No signed contracts {report.scope.period ? "active in this period" : "running today"}{report.scope.country ? ` in ${countryName(report.scope.country)}` : ""}.</Empty>
      ) : (
        <>
          <p className="text-sm">
            <Link href={contractsHref()} className="text-2xl font-black tabular-nums underline-offset-4 hover:underline">
              {formatMoney(report.spendTotal.eur, "EUR")}
            </Link>{" "}
            <span className="text-muted">a year, {report.spendTotal.count} contracts</span>
          </p>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <h3 className="text-sm font-extrabold">By country</h3>
              <BarChart
                label="Annual value by country"
                bars={report.spendByCountry.map((r) => ({ key: r.key, label: r.label, value: r.eur, display: formatMoney(r.eur, "EUR"), sub: r.local.some((l) => l.currency !== "EUR") ? localText(r) : undefined, href: contractsHref(r.key) }))}
              />
              <TableToggle>
                <SpendTable rows={report.spendByCountry} by="Country" total={report.spendTotal} />
              </TableToggle>
            </div>
            <div className="space-y-3">
              <h3 className="text-sm font-extrabold">By category</h3>
              <BarChart
                label="Annual value by category"
                bars={report.spendByCategory.map((r) => ({ key: r.key, label: r.label, value: r.eur, display: formatMoney(r.eur, "EUR"), sub: localText(r), href: contractsHref() }))}
              />
              <TableToggle>
                <SpendTable rows={report.spendByCategory} by="Category" total={report.spendTotal} />
              </TableToggle>
            </div>
          </div>
        </>
      )}
    </Section>
  );
}

export function BaselineSection({ report, countryParam }: Ctx) {
  const rows = report.baseline;
  // A table only for the tenders with a figure; the others are listed with the reason there is none.
  const counted = rows.flatMap((b) => (b.saving.ok ? [{ ...b, saving: b.saving }] : []));
  const missing = rows.flatMap((b) => (b.saving.ok ? [] : [{ ...b, reason: b.saving.reason }]));
  const tenderLink = (b: { tenderId: string; reference: string }) => (
    <Link href={withCountry(`/tenders/${b.tenderId}/memo`, countryParam)} className="font-bold underline-offset-2 hover:underline">
      {b.reference}
    </Link>
  );
  return (
    <Section
      id="baseline-savings"
      title="Savings against each tender's baseline"
      intro="The tender's named baseline minus the total of the option an approver approved in the decision memo (expected scenario). Nothing counts before an approved award. Kept apart from negotiation savings: the two are never added."
    >
      <ScopeBlock scope="group" active={report.scope.country !== null}>
        {rows.length === 0 ? (
          <Empty>{report.scope.period ? "No award was approved in this period." : "No tenders that count yet."}</Empty>
        ) : (
          <div className="space-y-4">
            {counted.length > 0 && (
              // Below 768 px each saving is a card, so the figure is never behind a sideways scroll; the table prints.
              <ul aria-label="Savings against each tender's baseline" className="space-y-3 md:hidden print:hidden">
                {counted.map((b) => (
                  <li key={b.tenderId} className="space-y-2 rounded-control border border-line p-3 text-sm">
                    <p>
                      {tenderLink(b)} <span className="text-muted">— {b.title}</span>
                    </p>
                    <p className="text-xs text-muted">
                      {b.approval?.optionLabel}, approved by {b.approval?.approvedByName} on {b.approval ? formatCalendarDate(b.approval.approvedOn) : ""}
                    </p>
                    <Figures
                      items={[
                        ["Baseline", formatMoney(b.saving.baselineEur, "EUR")],
                        ["Approved total", formatMoney(b.saving.approvedEur, "EUR")],
                        ["Saving", `${formatMoney(b.saving.savingEur, "EUR")} (${formatPct(b.saving.savingPct, 2)})`, true],
                      ]}
                    />
                  </li>
                ))}
              </ul>
            )}
            {counted.length > 0 && (
              <div className="table-scroll hidden rounded-control border border-line md:block print:block">
                <table className="w-full min-w-[640px] text-sm">
                  <caption className="sr-only">Savings against each tender&apos;s baseline</caption>
                  <thead className="bg-subtle">
                    <tr>
                      <th scope="col" className={th}>
                        Tender
                      </th>
                      <th scope="col" className={th}>
                        Approved award
                      </th>
                      <th scope="col" className={thNum}>
                        Baseline (EUR)
                      </th>
                      <th scope="col" className={thNum}>
                        Approved total (EUR)
                      </th>
                      <th scope="col" className={thNum}>
                        Saving (EUR)
                      </th>
                      <th scope="col" className={thNum}>
                        Saving (%)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line align-top">
                    {counted.map((b) => (
                      <tr key={b.tenderId}>
                        <th scope="row" className={`${td} text-left`}>
                          {tenderLink(b)}
                          <span className="block text-xs font-normal text-muted">{b.title}</span>
                          {b.baselineLabel && <span className="block text-xs font-normal text-muted">Baseline: {b.baselineLabel}</span>}
                        </th>
                        <td className={td}>
                          {b.approval?.optionLabel}
                          <span className="block text-xs text-muted">
                            Approved by {b.approval?.approvedByName} on {b.approval ? formatCalendarDate(b.approval.approvedOn) : ""}
                          </span>
                        </td>
                        <td className={tdNum}>{formatMoney(b.saving.baselineEur, "EUR")}</td>
                        <td className={tdNum}>{formatMoney(b.saving.approvedEur, "EUR")}</td>
                        <td className={`${tdNum} font-extrabold`}>{formatMoney(b.saving.savingEur, "EUR")}</td>
                        <td className={tdNum}>{formatPct(b.saving.savingPct, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {missing.length > 0 && (
              <ul aria-label="Tenders without a saving figure" className="divide-y divide-line rounded-control border border-line">
                {missing.map((b) => (
                  <li key={b.tenderId} className="space-y-1 p-3 text-sm">
                    <p>
                      {tenderLink(b)} <span className="text-muted">— {b.title}</span>
                    </p>
                    <p className="text-muted">{b.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </ScopeBlock>
    </Section>
  );
}

export function NegotiationSection({ report, countryParam }: Ctx) {
  const rows = report.negotiation;
  return (
    <Section
      id="negotiation-savings"
      title="Negotiation savings against first offers"
      intro={`Per offer: its first offer's total minus its current total, after confirmed revised figures (expected scenario${report.scope.country ? `, ${countryName(report.scope.country)}` : ""}). Not totalled: agencies compete for the same award. Kept apart from baseline savings.`}
    >
      {rows.length === 0 ? (
        <Empty>{report.scope.period ? "No revised figures were confirmed in this period." : "No confirmed revised figures yet."}</Empty>
      ) : (
        <div className="space-y-3">
          <ul aria-label="Negotiation savings against first offers, per offer" className="space-y-3 md:hidden print:hidden">
            {rows.map((n) => (
              <li key={n.offerId} className="space-y-2 rounded-control border border-line p-3 text-sm">
                <p>
                  <Link href={withCountry(`/tenders/${n.tenderId}/negotiation`, countryParam) + `#offer-${n.offerId}`} className="font-bold underline-offset-2 hover:underline">
                    {n.agencyName}
                  </Link>
                </p>
                <p className="text-xs text-muted">
                  {n.reference} · last revised figure confirmed {formatCalendarDate(n.lastConfirmedOn)}
                </p>
                {n.saving.comparable ? (
                  <Figures
                    items={[
                      ["First offer", formatMoney(n.saving.firstEur, "EUR")],
                      ["Current", formatMoney(n.saving.currentEur, "EUR")],
                      ["Saving", `${formatMoney(n.saving.savingEur, "EUR")} (${formatPct(n.saving.savingPct, 2)})`, true],
                    ]}
                  />
                ) : (
                  <p className="text-muted">Insufficient data: {n.saving.reason}</p>
                )}
              </li>
            ))}
          </ul>
        <div className="table-scroll hidden rounded-control border border-line md:block print:block">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">Negotiation savings against first offers, per offer</caption>
            <thead className="bg-subtle">
              <tr>
                <th scope="col" className={th}>
                  Offer
                </th>
                <th scope="col" className={thNum}>
                  First offer (EUR)
                </th>
                <th scope="col" className={thNum}>
                  Current (EUR)
                </th>
                <th scope="col" className={thNum}>
                  Saving (EUR)
                </th>
                <th scope="col" className={thNum}>
                  Saving (%)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line align-top">
              {rows.map((n) => (
                <tr key={n.offerId}>
                  <th scope="row" className={`${td} text-left`}>
                    <Link href={withCountry(`/tenders/${n.tenderId}/negotiation`, countryParam) + `#offer-${n.offerId}`} className="font-bold underline-offset-2 hover:underline">
                      {n.agencyName}
                    </Link>
                    <span className="block text-xs font-normal text-muted">
                      {n.reference} · last revised figure confirmed {formatCalendarDate(n.lastConfirmedOn)}
                    </span>
                  </th>
                  {n.saving.comparable ? (
                    <>
                      <td className={tdNum}>{formatMoney(n.saving.firstEur, "EUR")}</td>
                      <td className={tdNum}>{formatMoney(n.saving.currentEur, "EUR")}</td>
                      <td className={`${tdNum} font-extrabold`}>{formatMoney(n.saving.savingEur, "EUR")}</td>
                      <td className={tdNum}>{formatPct(n.saving.savingPct, 2)}</td>
                    </>
                  ) : (
                    <td colSpan={4} className={`${td} text-muted`}>
                      Insufficient data: {n.saving.reason}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>
      )}
    </Section>
  );
}

/** Labelled figures for the narrow-screen cards: label above, value below, the saving in bold. */
function Figures({ items }: { items: [label: string, value: string, strong?: boolean][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
      {items.map(([label, value, strong]) => (
        <div key={label} className="min-w-0">
          <dt className="label-caps text-muted">{label}</dt>
          <dd className={`tabular-nums ${strong ? "font-extrabold" : ""}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ProgressSection({ report, countryParam }: Ctx) {
  return (
    <Section id="in-progress" title="Tenders in progress" intro="Every tender that counts (never the samples) without a current approved award, with its stage as of today.">
      {report.inProgress.length === 0 ? (
        <Empty>No tenders in progress{report.scope.country ? ` in ${countryName(report.scope.country)}` : ""}.</Empty>
      ) : (
        <ul className="divide-y divide-line">
          {report.inProgress.map((t) => (
            <li key={t.tenderId} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <Link href={withCountry(`/tenders/${t.tenderId}`, countryParam)} className="min-w-0 font-bold underline-offset-2 hover:underline">
                {t.reference} <span className="font-normal text-muted">— {t.title}</span>
              </Link>
              <span className="pill pill-ask">{t.statusLabel}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function WindowsSection({ report, countryParam }: Ctx) {
  const total = DEADLINE_BUCKETS.reduce((n, b) => n + report.windows[b], 0);
  const href = (b: string) => withCountry(b === "later" ? "/contracts#bucket-later" : `/contracts?window=${b}`, countryParam);
  return (
    <Section id="notice-windows" title="Contracts by notice window" intro="Notice deadline = end date minus notice period; counted as of today, as on the contract tracker.">
      {total === 0 ? (
        <Empty>No contracts{report.scope.country ? ` in ${countryName(report.scope.country)}` : ""}.</Empty>
      ) : (
        <>
          <BarChart
            label="Contracts by notice window"
            bars={DEADLINE_BUCKETS.map((b) => ({
              key: b,
              label: BUCKET_LABELS[b],
              value: dec(String(report.windows[b])),
              display: `${report.windows[b]} ${report.windows[b] === 1 ? "contract" : "contracts"}`,
              href: href(b),
            }))}
          />
          <TableToggle>
            <table className="w-full min-w-[320px] text-sm">
              <caption className="sr-only">Contracts by notice window</caption>
              <thead className="bg-subtle">
                <tr>
                  <th scope="col" className={th}>
                    Notice window
                  </th>
                  <th scope="col" className={thNum}>
                    Contracts
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {DEADLINE_BUCKETS.map((b) => (
                  <tr key={b}>
                    <th scope="row" className={`${td} text-left font-bold`}>
                      <Link href={href(b)} className="underline-offset-2 hover:underline">
                        {BUCKET_LABELS[b]}
                      </Link>
                    </th>
                    <td className={tdNum}>{report.windows[b]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableToggle>
        </>
      )}
    </Section>
  );
}

/** Every section, in reading order. */
export function ReportSections(ctx: Ctx) {
  return (
    <div className="space-y-6">
      <SpendSection {...ctx} />
      {/* Full width: side by side, the savings tables (min 640 px) hid their saving columns behind a scroll at 1440. */}
      <BaselineSection {...ctx} />
      <NegotiationSection {...ctx} />
      <div className="grid gap-6 xl:grid-cols-2">
        <ProgressSection {...ctx} />
        <WindowsSection {...ctx} />
      </div>
    </div>
  );
}
