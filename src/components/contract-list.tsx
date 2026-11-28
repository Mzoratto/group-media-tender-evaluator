import Link from "next/link";
import type { ContractRow } from "@/db/queries/contracts";
import { dec, formatCalendarDate, formatMoney } from "@/domain/calc";
import { BUCKET_PILLS, contractEur, relativeDays, type ContractTimeline } from "@/domain/contracts";
import { countryName } from "@/domain/countries";
import { CATEGORY_LABELS } from "@/domain/labels";
import { withCountry } from "@/lib/country-view";

// Contract rows for the tracker (slice 10): a table from 1280 px, cards below it (two per row from 768). With the
// sidebar beside it (from 1024), the content is too narrow for six columns before 1280. A contract whose notice
// deadline has passed carries its consequence in one sentence ("… · renews automatically on … for 12 months").

export type ContractItem = ContractRow & { timeline: ContractTimeline };

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

function Value({ c }: { c: ContractItem }) {
  const eur = contractEur(c.annualValue, c.currency, c.fxRatePerEur, c.fxDate);
  return (
    <>
      <span className="block font-extrabold tabular-nums">{formatMoney(dec(c.annualValue), c.currency)}</span>
      {c.currency !== "EUR" && (
        <details className="text-xs">
          <summary className="cursor-pointer tabular-nums">{formatMoney(eur.eur, "EUR")}</summary>
          <span className="mt-1 block text-muted">
            {eur.formula}, rate of {formatCalendarDate(c.fxDate)} entered with the contract
          </span>
        </details>
      )}
    </>
  );
}

function Deadline({ c }: { c: ContractItem }) {
  const t = c.timeline;
  return (
    <>
      <span className="block font-extrabold tabular-nums">{formatCalendarDate(t.deadline)}</span>
      <span className="block text-xs text-muted">{t.daysToDeadline < 0 ? `passed ${relativeDays(t.daysToDeadline)}` : relativeDays(t.daysToDeadline)}</span>
      <span className={`pill ${BUCKET_PILLS[t.bucket].className} mt-1`}>{BUCKET_PILLS[t.bucket].label}</span>
    </>
  );
}

function End({ c }: { c: ContractItem }) {
  return (
    <>
      <span className="block text-xs text-muted">
        {c.autoRenewal && c.renewalTermMonths ? `Renews automatically · ${plural(c.renewalTermMonths, "month")}` : "Ends"}
      </span>
      <span className="block tabular-nums">{formatCalendarDate(c.endDate)}</span>
    </>
  );
}

function Supplier({ c, highlighted, href }: { c: ContractItem; highlighted: boolean; href: string }) {
  return (
    <>
      <Link href={href} className="font-extrabold underline-offset-2 hover:underline">
        {c.supplier}
      </Link>
      <span className="block text-xs text-muted">
        {CATEGORY_LABELS[c.category] ?? c.category} · {countryName(c.countryCode)}
      </span>
      {c.archived && <span className="pill pill-dark mt-1">Archived</span>}
      {highlighted && <span className="pill pill-ok mt-1">Just added</span>}
    </>
  );
}

/** The consequence of a passed deadline, in words; shown on the row itself. */
function Consequence({ c }: { c: ContractItem }) {
  if (c.timeline.bucket !== "passed") return null;
  return <p className="rounded-control bg-warn-bg px-3 py-2 text-sm font-bold text-warn-fg">{c.timeline.summary}</p>;
}

/** `countryParam`: the list's explicit country choice, carried to the edit page so its redirects return to the same view. */
export function ContractList({ items, label, highlightId, countryParam = null }: { items: ContractItem[]; label: string; highlightId?: string; countryParam?: string | null }) {
  const edit = (c: ContractItem) => withCountry(`/contracts/${c.id}`, countryParam);
  return (
    <>
      <div className="card table-scroll hidden xl:block">
        {/* Fixed widths: the window groups are separate tables, and their columns line up down the page. */}
        <table className="w-full min-w-[760px] table-fixed text-sm" aria-label={label}>
          <colgroup>
            <col className="w-[27%]" />
            <col className="w-[17%]" />
            <col className="w-[18%]" />
            <col className="w-[19%]" />
            <col className="w-[9%]" />
            <col className="w-[10%]" />
          </colgroup>
          <thead className="bg-subtle text-left">
            <tr>
              <th scope="col" className="label-caps px-4 py-3 text-muted">Supplier</th>
              <th scope="col" className="label-caps px-4 py-3 text-right text-muted">Annual value</th>
              <th scope="col" className="label-caps px-4 py-3 text-muted">Notice deadline</th>
              <th scope="col" className="label-caps px-4 py-3 text-muted">Contract end</th>
              <th scope="col" className="label-caps px-4 py-3 text-right text-muted">Notice</th>
              <th scope="col" className="px-4 py-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          {items.map((c) => (
            <tbody key={c.id} className={`border-t border-line align-top first-of-type:border-t-0 ${c.timeline.bucket === "passed" ? "bg-warn-bg/40" : ""}`}>
              <tr>
                <td className="px-4 pt-3.5 pb-3">
                  <Supplier c={c} highlighted={c.id === highlightId} href={edit(c)} />
                </td>
                <td className="px-4 pt-3.5 pb-3 text-right">
                  <Value c={c} />
                </td>
                <td className="px-4 pt-3.5 pb-3">
                  <Deadline c={c} />
                </td>
                <td className="px-4 pt-3.5 pb-3">
                  <End c={c} />
                </td>
                <td className="px-4 pt-3.5 pb-3 text-right whitespace-nowrap tabular-nums">{plural(c.noticeDays, "day")}</td>
                <td className="px-4 pt-3.5 pb-3 text-right">
                  <Link href={edit(c)} className="btn btn-secondary text-xs">
                    Edit<span className="sr-only"> {c.supplier}</span>
                  </Link>
                </td>
              </tr>
              {c.timeline.bucket === "passed" && (
                <tr>
                  <td colSpan={6} className="px-4 pb-3.5">
                    <Consequence c={c} />
                  </td>
                </tr>
              )}
            </tbody>
          ))}
        </table>
      </div>

      <ul className="grid gap-3 md:grid-cols-2 xl:hidden" aria-label={label}>
        {items.map((c) => (
          <li key={c.id} className="card space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Supplier c={c} highlighted={c.id === highlightId} href={edit(c)} />
              </div>
              <Link href={edit(c)} className="btn btn-secondary shrink-0 text-xs">
                Edit<span className="sr-only"> {c.supplier}</span>
              </Link>
            </div>
            <Consequence c={c} />
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="label-caps text-muted">Notice deadline</dt>
                <dd>
                  <Deadline c={c} />
                </dd>
              </div>
              <div>
                <dt className="label-caps text-muted">Contract end</dt>
                <dd>
                  <End c={c} />
                </dd>
              </div>
              <div>
                <dt className="label-caps text-muted">Annual value</dt>
                <dd>
                  <Value c={c} />
                </dd>
              </div>
              <div>
                <dt className="label-caps text-muted">Notice</dt>
                <dd className="tabular-nums">{plural(c.noticeDays, "day")}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
