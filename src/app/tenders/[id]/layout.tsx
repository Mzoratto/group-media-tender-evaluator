import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { TenderNav } from "@/components/tender-nav";
import { TenderStatus } from "@/components/tender-status";
import { getTenderHeader } from "@/db/queries/tenders";
import { CATEGORY_LABELS, TENDER_TYPE_LABELS } from "@/domain/labels";

export default async function TenderLayout({ children, params }: LayoutProps<"/tenders/[id]">) {
  await connection();
  const { id } = await params;
  const tender = await getTenderHeader(id);
  if (!tender) notFound();

  return (
    <div className="space-y-6">
      {/* On paper the memo carries the tender title itself. */}
      <div className="space-y-2 print:hidden">
        <Link href="/tenders" className="text-sm text-slate-600 hover:text-slate-900">
          ← Tenders
        </Link>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
            {TENDER_TYPE_LABELS[tender.type] ?? tender.type}
          </span>
          <span>{CATEGORY_LABELS[tender.category] ?? tender.category}</span>
          <span aria-hidden>·</span>
          <TenderStatus tenderId={tender.id} stage={tender.status} />
          {tender.isSample && (
            <span className="rounded bg-violet-100 px-1.5 py-0.5 font-medium text-violet-800">
              Sample: not counted in reports
            </span>
          )}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight print:text-sm">{tender.title}</h1>
      </div>
      <TenderNav tenderId={tender.id} />
      {children}
    </div>
  );
}
