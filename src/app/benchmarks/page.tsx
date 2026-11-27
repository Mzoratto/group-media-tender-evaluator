import Link from "next/link";
import { connection } from "next/server";
import type Decimal from "decimal.js";
import { getBenchmarkRecords, listBenchmarks, type BenchmarkRow } from "@/db/queries/benchmarks";
import { BENCHMARK_METRICS, METRIC_LABELS, type BenchmarkMetric } from "@/domain/benchmark";
import { CHANNEL_LABELS, CHANNELS, type Channel } from "@/domain/calc";
import { countryName, countryOrder } from "@/domain/countries";

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));
const select = "w-full max-w-full rounded-md border border-slate-300 bg-white px-2 py-1 sm:w-auto";

function channelOrRole(r: BenchmarkRow): string {
  if (r.channel) return CHANNEL_LABELS[r.channel as Channel] ?? r.channel;
  return r.role ?? "—";
}

const number = (v: Decimal, decimals: number) =>
  new Intl.NumberFormat("en-GB", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v.toNumber());

/** The value, and for commission and fees what it is a share of (D39). */
function ValueCell({ r }: { r: BenchmarkRow }) {
  if (r.metric === "cpm" || r.metric === "day_rate") return <>{number(r.value, r.metric === "cpm" ? 2 : 0)}</>;
  const detail =
    r.metric === "commission_pct"
      ? r.rateBasis === "effective"
        ? `effective at expected volume${r.headlinePct && !r.headlinePct.toDecimalPlaces(2).equals(r.value.toDecimalPlaces(2)) ? ` · headline ${number(r.headlinePct, 2)}%` : ""}`
        : "headline rate"
      : `of ${r.countryCode ? "" : "group "}media cost${r.amount && r.currency ? ` · ${number(r.amount, 0)} ${r.currency} a year` : ""}`;
  return (
    <>
      {number(r.value, 2)}%<span className="block text-xs text-slate-500">{detail}</span>
    </>
  );
}

function Filter({ id, label, name, value, options }: { id: string; label: string; name: string; value: string; options: [string, string][] }) {
  return (
    <div className="w-full space-y-1 sm:w-auto">
      <label htmlFor={id} className="block text-xs font-medium text-slate-700">
        {label}
      </label>
      <select id={id} name={name} defaultValue={value} className={select}>
        <option value="">All</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

export default async function BenchmarksPage({ searchParams }: PageProps<"/benchmarks">) {
  await connection();
  const query = await searchParams;
  const filters = {
    metric: one(query.metric),
    country: one(query.country),
    channelOrRole: one(query.item),
    year: Number(one(query.year)) || undefined,
    kind: one(query.kind),
  };
  const [all, rows] = await Promise.all([getBenchmarkRecords(), listBenchmarks(filters)]);
  const countries = [...new Set(all.flatMap((r) => (r.countryCode ? [r.countryCode] : [])))].sort((a, b) => countryOrder(a) - countryOrder(b));
  const roles = [...new Set(all.flatMap((r) => (r.role ? [r.role] : [])))].sort();
  const years = [...new Set(all.map((r) => r.year))].sort((a, b) => b - a);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Benchmarks</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          The group price database: CPMs by country, channel and year in local currency; commission and fees as a share of the media cost
          they cover (commission at the expected volume, labelled when only the headline rate is known); and day rates by role. Reviewed
          offer prices join it automatically as quoted records; contracted records come from signed contracts (here: fictional seed data).
          Sample tenders never count.
        </p>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3 text-sm" aria-label="Filter benchmarks">
        <Filter id="bm-metric" label="Metric" name="metric" value={filters.metric} options={BENCHMARK_METRICS.map((m) => [m, METRIC_LABELS[m]])} />
        <Filter
          id="bm-country"
          label="Country"
          name="country"
          value={filters.country}
          options={[...countries.map((c): [string, string] => [c, countryName(c)]), ["group", "Group level"]]}
        />
        <Filter
          id="bm-item"
          label="Channel or role"
          name="item"
          value={filters.channelOrRole}
          options={[...CHANNELS.map((c): [string, string] => [c, CHANNEL_LABELS[c]]), ...roles.map((r): [string, string] => [r, r])]}
        />
        <Filter id="bm-year" label="Year" name="year" value={filters.year ? String(filters.year) : ""} options={years.map((y) => [String(y), String(y)])} />
        <Filter
          id="bm-kind"
          label="Kind"
          name="kind"
          value={filters.kind}
          options={[
            ["quoted", "Quoted"],
            ["contracted", "Contracted"],
          ]}
        />
        <button type="submit" className="rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-100">
          Filter
        </button>
        <Link href="/benchmarks" className="py-1 text-slate-600 underline">
          Clear
        </Link>
      </form>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">No records match.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full min-w-[860px] text-sm" aria-label="Benchmark records">
            <caption className="px-4 py-2 text-left text-xs text-slate-500">
              {rows.length} {rows.length === 1 ? "record" : "records"}
            </caption>
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Metric</th>
                <th scope="col" className="px-4 py-2 font-medium">Country</th>
                <th scope="col" className="px-4 py-2 font-medium">Channel or role</th>
                <th scope="col" className="px-4 py-2 font-medium">Year</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Value (local currency or % of media cost)</th>
                <th scope="col" className="px-4 py-2 font-medium">Currency</th>
                <th scope="col" className="px-4 py-2 font-medium">Kind</th>
                <th scope="col" className="px-4 py-2 font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 align-top">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2">{METRIC_LABELS[r.metric as BenchmarkMetric]}</td>
                  <td className="px-4 py-2">{r.countryCode ? countryName(r.countryCode) : "Group level"}</td>
                  <td className="px-4 py-2">{channelOrRole(r)}</td>
                  <td className="px-4 py-2 tabular-nums">{r.year}</td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <ValueCell r={r} />
                  </td>
                  <td className="px-4 py-2">{r.currency ?? "—"}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-xs font-medium ${r.kind === "contracted" ? "bg-indigo-50 text-indigo-900" : "bg-slate-100 text-slate-700"}`}
                    >
                      {r.kind === "contracted" ? "Contracted" : "Quoted"}
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    {r.source ? (
                      <Link href={`/tenders/${r.source.tenderId}/offers/${r.source.offerId}`} className="underline">
                        {r.sourceLabel}
                      </Link>
                    ) : (
                      <span className="text-slate-600">{r.sourceLabel}</span>
                    )}
                    <span className="block text-xs text-slate-500">recorded {r.recordedOn}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
