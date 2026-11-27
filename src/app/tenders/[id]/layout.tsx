import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CountrySwitch } from "@/components/country-switch";
import { TenderNav } from "@/components/tender-nav";
import { TenderStatus } from "@/components/tender-status";
import { TenderSwitcher } from "@/components/tender-switcher";
import { getTenderCountries, getTenderHeader, listTenders } from "@/db/queries/tenders";
import { CATEGORY_LABELS, TENDER_TYPE_LABELS } from "@/domain/labels";
import { getCurrentUser } from "@/lib/current-user";

export default async function TenderLayout({ children, params }: LayoutProps<"/tenders/[id]">) {
  await connection();
  const { id } = await params;
  const [tender, countries, user, tenders] = await Promise.all([getTenderHeader(id), getTenderCountries(id), getCurrentUser(), listTenders()]);
  if (!tender) notFound();

  return (
    <div className="space-y-5">
      <TenderSwitcher tenders={tenders} activeId={tender.id} />
      {/* On paper the memo carries the tender title itself. */}
      <header className="space-y-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <span className="pill pill-dark">{TENDER_TYPE_LABELS[tender.type] ?? tender.type}</span>
          <span className="pill pill-ask">{CATEGORY_LABELS[tender.category] ?? tender.category}</span>
          <TenderStatus tenderId={tender.id} stage={tender.status} />
          {tender.isSample && <span className="pill pill-warn">Sample: not counted in reports</span>}
        </div>
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl print:text-sm">{tender.title}</h1>
        {countries.length > 1 && <CountrySwitch countries={countries} homeCountry={user.homeCountry} />}
      </header>
      <TenderNav tenderId={tender.id} />
      {children}
    </div>
  );
}
