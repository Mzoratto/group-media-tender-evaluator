import Link from "next/link";
import { connection } from "next/server";
import { LinkPending } from "@/components/link-pending";
import { listTenders } from "@/db/queries/tenders";
import { TenderStatus } from "@/components/tender-status";
import { CATEGORY_LABELS, TENDER_TYPE_LABELS } from "@/domain/labels";

export default async function TendersPage() {
  await connection();
  const tenders = await listTenders();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Tenders</h1>
        <p className="mt-1 text-sm text-slate-600">
          Group sourcing for media and marketing spend across CZ, SK, PL, RO, HR, ME and LT.
        </p>
      </div>

      {tenders.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="font-medium">No tenders yet</p>
          <p className="mt-1 text-sm text-slate-600">
            Load the demo data with <code className="rounded bg-slate-100 px-1">npm run db:seed</code>.
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {tenders.map((t) => (
            <li key={t.id} className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                  {TENDER_TYPE_LABELS[t.type] ?? t.type}
                </span>
                <span>{CATEGORY_LABELS[t.category] ?? t.category}</span>
                <span aria-hidden>·</span>
                <TenderStatus tenderId={t.id} stage={t.status} />
                {t.isSample && (
                  <span className="rounded bg-violet-100 px-1.5 py-0.5 font-medium text-violet-800">
                    Sample: not counted in reports
                  </span>
                )}
              </div>
              <h2 className="mt-2 text-base font-semibold">
                <Link href={`/tenders/${t.id}`} className="hover:underline">
                  {t.title}
                  <LinkPending />
                </Link>
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {t.countryCount} {t.countryCount === 1 ? "country" : "countries"} · {t.offerCount}{" "}
                {t.offerCount === 1 ? "offer" : "offers"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
