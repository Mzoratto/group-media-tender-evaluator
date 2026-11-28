import { connection } from "next/server";
import { Suspense } from "react";
import { CountrySwitch } from "@/components/country-switch";
import { PrintButton } from "@/components/memo-approval";
import { ReportSections } from "@/components/report-sections";
import { CountryNote } from "@/components/scope";
import { getBlindersByTender } from "@/db/queries/blinding";
import { getReport } from "@/db/queries/report";
import { blindReport } from "@/db/queries/report-blinding";
import { COUNTRY_CODES } from "@/domain/countries";
import { quarterOf } from "@/domain/report";
import { DEMO_LABEL, reportMeta, reportPeriod } from "@/domain/report-sheets";
import { getCurrentUser } from "@/lib/current-user";
import { resolveCountryView } from "@/lib/country-view";
import { todayInPrague } from "@/lib/today";

// The periodic report (slice 11): the dashboard's sections for a month, a quarter or a custom period, with a header
// that says what, when and by whom, an XLSX export and a print stylesheet (the PDF). Country filter as on the
// dashboard (D40). Spend is the annual value of the contracts active in the period, never split by days (D63).

type Query = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** Quarters offered in the picker: this year's and the two years before, newest first. */
function quarterOptions(today: string): string[] {
  const year = Number(today.slice(0, 4));
  return [year, year - 1, year - 2].flatMap((y) => [4, 3, 2, 1].map((q) => `${y}-Q${q}`));
}

function PeriodPicker({ today, period, from, to, countryParam }: { today: string; period: string | undefined; from: string; to: string; countryParam: string | null }) {
  const country = countryParam && <input type="hidden" name="country" value={countryParam} />;
  const month = period && /^\d{4}-\d{2}$/.test(period) ? period : today.slice(0, 7);
  const quarter = period && /^\d{4}-Q[1-4]$/.test(period) ? period : quarterOf(today);
  return (
    <section aria-labelledby="period-picker" className="card space-y-3 p-5 print:hidden">
      <h2 id="period-picker" className="text-sm font-extrabold">
        Choose a period
      </h2>
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <form method="get" action="/reports" aria-label="Month" className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <label htmlFor="period-month" className="label-caps block text-muted">
              Month
            </label>
            <input id="period-month" type="month" name="period" required defaultValue={month} className="field" />
          </div>
          {country}
          <button type="submit" className="btn btn-secondary">
            Show month
          </button>
        </form>
        <form method="get" action="/reports" aria-label="Quarter" className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <label htmlFor="period-quarter" className="label-caps block text-muted">
              Quarter
            </label>
            <select id="period-quarter" name="period" defaultValue={quarter} className="field">
              {quarterOptions(today).map((q) => (
                <option key={q} value={q}>
                  {q.replace(/^(\d{4})-(Q\d)$/, "$2 $1")}
                </option>
              ))}
            </select>
          </div>
          {country}
          <button type="submit" className="btn btn-secondary">
            Show quarter
          </button>
        </form>
        <form method="get" action="/reports" aria-label="Custom period" className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <label htmlFor="period-from" className="label-caps block text-muted">
              From
            </label>
            <input id="period-from" type="date" name="from" required defaultValue={from} className="field" />
          </div>
          <div className="space-y-1">
            <label htmlFor="period-to" className="label-caps block text-muted">
              To
            </label>
            <input id="period-to" type="date" name="to" required defaultValue={to} className="field" />
          </div>
          {country}
          <button type="submit" className="btn btn-secondary">
            Show period
          </button>
        </form>
      </div>
    </section>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Query> }) {
  await connection();
  const query = await searchParams;
  const user = await getCurrentUser();
  const view = resolveCountryView(query.country, user.homeCountry, COUNTRY_CODES);
  const today = todayInPrague();
  const input = { period: first(query.period), from: first(query.from), to: first(query.to) };
  const parsed = reportPeriod(input, today);
  const period = parsed.ok ? parsed.value : null;
  const report = period ? blindReport(await getReport({ period, country: view.country, today }), await getBlindersByTender()) : null;
  const meta = period ? reportMeta({ period, now: new Date(), user, country: view.country }) : null;

  // The export gets the same period and the same countries, stated explicitly.
  const exportQuery = new URLSearchParams(
    period && input.period === undefined && input.from !== undefined ? { from: period.from, to: period.to } : { period: input.period ?? quarterOf(today) },
  );
  exportQuery.set("country", view.param ?? view.country ?? "all");

  return (
    <div className="space-y-6 print:space-y-4">
      <header aria-labelledby="report-heading" className="card space-y-3 p-5 print:border-0 print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 id="report-heading" className="text-3xl font-black tracking-tight print:text-xl">
            Report
          </h1>
          <span className="pill bg-accent text-carbon">{DEMO_LABEL}</span>
        </div>
        {meta ? (
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_minmax(0,1fr)] print:grid-cols-[auto_minmax(0,1fr)]">
            <dt className="label-caps text-muted">Period</dt>
            <dd>{meta.period}</dd>
            <dt className="label-caps text-muted">Generated</dt>
            <dd>{meta.generatedAt}</dd>
            <dt className="label-caps text-muted">Generated by</dt>
            <dd>{meta.generatedBy}</dd>
            <dt className="label-caps text-muted">Countries</dt>
            <dd>{meta.country}</dd>
          </dl>
        ) : (
          <p className="text-sm text-muted">Choose a month, a quarter or a custom period.</p>
        )}
        <p className="text-xs text-muted">{DEMO_LABEL}: every company, agency, person and figure is fictional. Sample tenders never count.</p>
        {meta && (
          <div className="flex flex-wrap gap-2 print:hidden">
            <a href={`/api/export/report.xlsx?${exportQuery.toString()}`} className="btn btn-primary">
              Export XLSX
            </a>
            <PrintButton />
          </div>
        )}
      </header>
      <PeriodPicker today={today} period={input.period} from={period?.from ?? ""} to={period?.to ?? ""} countryParam={view.param} />
      <Suspense>
        <CountrySwitch countries={[...COUNTRY_CODES]} homeCountry={user.homeCountry} />
      </Suspense>
      <CountryNote note={view.note} />
      {!parsed.ok && (
        <p role="alert" className="rounded-card bg-warn-bg p-3 text-sm text-warn-fg">
          {parsed.error}
        </p>
      )}
      {report && <ReportSections report={report} countryParam={view.param} />}
    </div>
  );
}
