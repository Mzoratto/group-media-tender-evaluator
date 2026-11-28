import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BlindScoringBanner } from "@/components/blind-scoring-banner";
import { CountrySwitch } from "@/components/country-switch";
import { TenderNav } from "@/components/tender-nav";
import { TenderStatus } from "@/components/tender-status";
import { TenderSwitcher } from "@/components/tender-switcher";
import { getTenderCountries, getTenderHeader, listTenders } from "@/db/queries/tenders";
import { CATEGORY_LABELS, TENDER_TYPE_LABELS } from "@/domain/labels";
import { getBlinding } from "@/db/queries/blinding";
import { getNegotiationCounts } from "@/db/queries/negotiation";
import { getCurrentUser } from "@/lib/current-user";

export default async function TenderLayout({ children, params }: LayoutProps<"/tenders/[id]">) {
  await connection();
  const { id } = await params;
  const [tender, countries, user, tenders] = await Promise.all([getTenderHeader(id), getTenderCountries(id), getCurrentUser(), listTenders()]);
  if (!tender) notFound();
  // After the 404 check: the count's queries need a valid tender id.
  const [negotiation, blinding] = await Promise.all([getNegotiationCounts(tender.id), getBlinding(tender.id)]);

  return (
    <div className="space-y-4">
      <TenderSwitcher tenders={tenders} activeId={tender.id} />
      {/* On paper the memo carries the tender title itself. */}
      <header className="card space-y-3 p-5 pb-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          {/* The stored, fictional tender reference (D49). */}
          <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-black text-carbon">{tender.reference}</span>
          <span className="pill pill-dark">{TENDER_TYPE_LABELS[tender.type] ?? tender.type}</span>
          <span className="pill pill-ask">{CATEGORY_LABELS[tender.category] ?? tender.category}</span>
          <TenderStatus tenderId={tender.id} stage={tender.status} />
          {tender.isSample && <span className="pill pill-warn">Sample: not counted in reports</span>}
          <span className="text-xs font-bold text-muted">{countries.join(" · ")}</span>
        </div>
        <h1 className="text-2xl font-black tracking-tight 2xl:text-3xl print:text-sm">{tender.title}</h1>
        {countries.length > 1 && <CountrySwitch countries={countries} homeCountry={user.homeCountry} />}
        <div className="-mx-5 border-t border-line px-4 pt-3">
          <TenderNav tenderId={tender.id} negotiationOpen={negotiation.awaitingReply + negotiation.pendingConfirmation} />
        </div>
      </header>
      <BlindScoringBanner blinding={blinding} />
      {children}
    </div>
  );
}
