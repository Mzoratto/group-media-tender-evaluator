import Link from "next/link";
import { connection } from "next/server";
import type Decimal from "decimal.js";
import { getBenchmarkRecords, listBenchmarks, type BenchmarkRow } from "@/db/queries/benchmarks";
import { BENCHMARK_METRICS, METRIC_LABELS, type BenchmarkMetric } from "@/domain/benchmark";
import { summariseBenchmarks, type BenchmarkGroup } from "@/domain/benchmark-summary";
import { CHANNEL_LABELS, CHANNELS, formatDecimal, type Channel } from "@/domain/calc";
import { countryName, countryOrder } from "@/domain/countries";

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));
const th = "label-caps px-4 py-3 text-muted";
const td = "px-4 py-3.5";

function channelOrRole(r: { channel: string | null; role: string | null }): string {
  if (r.channel) return CHANNEL_LABELS[r.channel as Channel] ?? r.channel;
  return r.role ?? "—";
}

/** CPMs with two decimals, day rates whole, commission and fee shares in % with two decimals. */
function valueText(metric: BenchmarkMetric, v: Decimal): string {
  if (metric === "cpm") return formatDecimal(v, 2);
  if (metric === "day_rate") return formatDecimal(v, 0);
  return `${formatDecimal(v, 2)}%`;
}

/** The value, and for commission and fees what it is a share of (D39). */
function ValueCell({ r }: { r: BenchmarkRow }) {
  if (r.metric === "cpm" || r.metric === "day_rate") return <>{valueText(r.metric, r.value)}</>;
  const detail =
    r.metric === "commission_pct"
      ? r.rateBasis === "effective"
        ? `effective at expected volume${r.headlinePct && !r.headlinePct.toDecimalPlaces(2).equals(r.value.toDecimalPlaces(2)) ? ` · headline ${formatDecimal(r.headlinePct, 2)}%` : ""}`
        : "headline rate"
      : `of ${r.countryCode ? "" : "group "}media cost${r.amount && r.currency ? ` · ${formatDecimal(r.amount, 0)} ${r.currency} a year` : ""}`;
  return (
    <>
      {valueText(r.metric, r.value)}
      <span className="block text-xs text-muted">{detail}</span>
    </>
  );
}

function groupScope(g: BenchmarkGroup): string {
  if (g.metric === "commission_pct") return "All countries";
  if (g.metric === "day_rate") return "All countries";
  return g.countryCode ? countryName(g.countryCode) : "Group level";
}

function Filter({ id, label, name, value, options }: { id: string; label: string; name: string; value: string; options: [string, string][] }) {
  return (
    <div className="w-full space-y-1 sm:w-auto">
      <label htmlFor={id} className="label-caps block text-muted">
        {label}
      </label>
      <select id={id} name={name} defaultValue={value} className="field sm:w-auto">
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
  const groups = summariseBenchmarks(rows);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-black tracking-tight">Rate benchmarks</h1>
        <p className="max-w-3xl text-sm text-muted">
          The group price database: CPMs by country, channel and year in local currency; commission and fees as a share of the media cost
          they cover (commission at the expected volume, labelled when only the headline rate is known); and day rates by role. Reviewed
          offer prices join it automatically as quoted records; contracted records come from signed contracts (here: fictional seed data).
          Sample tenders never count.
        </p>
      </div>

      <form method="get" className="card flex flex-wrap items-end gap-3 p-4 text-sm" aria-label="Filter benchmarks">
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
        <button type="submit" className="btn btn-primary">
          Filter
        </button>
        <Link href="/benchmarks" className="btn btn-secondary">
          Clear
        </Link>
      </form>

      {rows.length === 0 ? (
        <p className="card border-dashed p-6 text-sm text-muted">No records match.</p>
      ) : (
        <>
          <section aria-labelledby="summary-heading" className="space-y-2">
            <h2 id="summary-heading" className="text-lg font-black tracking-tight">
              Medians and quartiles
            </h2>
            <p className="max-w-3xl text-sm text-muted">
              Of the records that match the filters, latest year only, compared like with like (as on the offer pages). Quartiles from five records,
              the median only from three to four, &ldquo;Insufficient data&rdquo; below three. Method: linear interpolation between closest ranks (as
              Excel QUARTILE.INC): sort the n values and read position (n − 1) × 0.25, 0.5 and 0.75.
            </p>
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm" aria-label="Benchmark medians and quartiles">
                <thead className="bg-subtle text-left">
                  <tr>
                    <th scope="col" className={th}>Metric</th>
                    <th scope="col" className={th}>Scope</th>
                    <th scope="col" className={th}>Channel or role</th>
                    <th scope="col" className={`${th} text-right`}>Year</th>
                    <th scope="col" className={`${th} text-right`}>Records</th>
                    <th scope="col" className={`${th} text-right`}>Lower quartile</th>
                    <th scope="col" className={`${th} text-right`}>Median</th>
                    <th scope="col" className={`${th} text-right`}>Upper quartile</th>
                    <th scope="col" className={th}>Currency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {groups.map((g) => (
                    <tr key={`${g.metric}|${g.countryCode}|${g.channel}|${g.role}|${g.currency}`}>
                      <td className={td}>{METRIC_LABELS[g.metric]}</td>
                      <td className={td}>{groupScope(g)}</td>
                      <td className={td}>{channelOrRole(g)}</td>
                      <td className={`${td} text-right tabular-nums`}>{g.year}</td>
                      <td className={`${td} text-right tabular-nums`}>{g.n}</td>
                      {g.status === "insufficient" ? (
                        <td colSpan={3} className={`${td} text-right`}>
                          <span className="pill pill-ask">Insufficient data</span>
                        </td>
                      ) : (
                        <>
                          <td className={`${td} text-right tabular-nums`}>{g.status === "quartiles" ? valueText(g.metric, g.lower) : "—"}</td>
                          <td className={`${td} text-right font-extrabold tabular-nums`}>{valueText(g.metric, g.median)}</td>
                          <td className={`${td} text-right tabular-nums`}>{g.status === "quartiles" ? valueText(g.metric, g.upper) : "—"}</td>
                        </>
                      )}
                      <td className={td}>{g.currency ?? "%"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="records-heading" className="space-y-2">
            <h2 id="records-heading" className="text-lg font-black tracking-tight">
              Records
            </h2>
            <div className="card overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm" aria-label="Benchmark records">
                <caption className="px-4 py-2 text-left text-xs text-muted">
                  {rows.length} {rows.length === 1 ? "record" : "records"}
                </caption>
                <thead className="bg-subtle text-left">
                  <tr>
                    <th scope="col" className={th}>Metric</th>
                    <th scope="col" className={th}>Country</th>
                    <th scope="col" className={th}>Channel or role</th>
                    <th scope="col" className={`${th} text-right`}>Year</th>
                    <th scope="col" className={`${th} text-right`}>Value (local currency or % of media cost)</th>
                    <th scope="col" className={th}>Currency</th>
                    <th scope="col" className={th}>Kind</th>
                    <th scope="col" className={th}>Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line align-top">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className={td}>{METRIC_LABELS[r.metric as BenchmarkMetric]}</td>
                      <td className={td}>{r.countryCode ? countryName(r.countryCode) : "Group level"}</td>
                      <td className={td}>{channelOrRole(r)}</td>
                      <td className={`${td} text-right tabular-nums`}>{r.year}</td>
                      <td className={`${td} text-right tabular-nums`}>
                        <ValueCell r={r} />
                      </td>
                      <td className={td}>{r.currency ?? "—"}</td>
                      <td className={td}>
                        <span className={`pill ${r.kind === "contracted" ? "pill-dark" : "pill-ask"}`}>{r.kind === "contracted" ? "Contracted" : "Quoted"}</span>
                      </td>
                      <td className={td}>
                        {r.source ? (
                          <Link href={`/tenders/${r.source.tenderId}/offers/${r.source.offerId}`} className="font-bold underline">
                            {r.sourceLabel}
                          </Link>
                        ) : (
                          <span className="text-muted">{r.sourceLabel}</span>
                        )}
                        <span className="block text-xs text-muted">recorded {r.recordedOn}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
