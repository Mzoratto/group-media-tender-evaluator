import Link from "next/link";
import { connection } from "next/server";
import { CountrySwitch } from "@/components/country-switch";
import { ReportSections } from "@/components/report-sections";
import { CountryNote } from "@/components/scope";
import { getBlindersByTender } from "@/db/queries/blinding";
import { getReport } from "@/db/queries/report";
import { blindReport } from "@/db/queries/report-blinding";
import { formatCalendarDate } from "@/domain/calc";
import { COUNTRY_CODES, countryName } from "@/domain/countries";
import { quarterOf } from "@/domain/report";
import { getCurrentUser } from "@/lib/current-user";
import { resolveCountryView, withCountry } from "@/lib/country-view";
import { todayInPrague } from "@/lib/today";

// The dashboard (slice 11): group level, as of today, filtered by country like every tender page (D40): no parameter
// means the acting user's home country, `?country=all` all countries. Sample tenders never count (D22).

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  await connection();
  const query = await searchParams;
  const user = await getCurrentUser();
  const view = resolveCountryView(query.country, user.homeCountry, COUNTRY_CODES);
  const today = todayInPrague();
  const report = blindReport(await getReport({ period: null, country: view.country, today }), await getBlindersByTender());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl space-y-2">
          <h1 className="text-3xl font-black tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted">
            {view.country ? countryName(view.country) : "All countries"}, as of {formatCalendarDate(today)} (Prague). Every figure opens the page it comes from;
            sample tenders never count.
          </p>
        </div>
        <Link href={withCountry(`/reports?period=${quarterOf(today)}`, view.param)} className="btn btn-secondary">
          Report for a period
        </Link>
      </div>
      <CountrySwitch countries={[...COUNTRY_CODES]} homeCountry={user.homeCountry} />
      <CountryNote note={view.note} />
      <ReportSections report={report} countryParam={view.param} />
    </div>
  );
}
