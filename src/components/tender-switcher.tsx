import Link from "next/link";
import type { TenderSummary } from "@/db/queries/tenders";
import { LinkPending } from "./link-pending";

/**
 * One chip per tender (D48); the active one is carbon. Sample tenders sit apart and look secondary: they never
 * count in reports (D22).
 */
export function TenderSwitcher({ tenders, activeId }: { tenders: TenderSummary[]; activeId: string }) {
  const chip = (t: TenderSummary) => {
    const active = t.id === activeId;
    return (
      <li key={t.id} className="min-w-0 max-w-full">
        <Link
          href={`/tenders/${t.id}`}
          aria-current={active ? "page" : undefined}
          className={`inline-flex max-w-full items-center gap-2 rounded-control px-3 py-1.5 text-left text-xs font-bold ${
            active ? "bg-carbon text-on-carbon" : t.isSample ? "border border-dashed border-input-line text-muted hover:bg-card" : "border border-input-line bg-card hover:bg-subtle"
          }`}
        >
          <span className="sm:truncate">
            <span className={`font-black ${active ? "text-accent" : ""}`}>{t.reference}</span>
            <span className="font-medium"> — {t.title}</span>
          </span>
          <LinkPending />
        </Link>
      </li>
    );
  };
  const live = tenders.filter((t) => !t.isSample);
  const samples = tenders.filter((t) => t.isSample);
  return (
    <nav aria-label="Tenders" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
      <ul className="flex min-w-0 max-w-full flex-wrap gap-2">
        {live.map(chip)}
        {/* Slice 08. Below 1440 px only "+", so the seeded tenders still fit on one line; named "New tender" for everyone. */}
        <li>
          <Link
            href="/tenders/new"
            aria-label="New tender"
            title="New tender"
            className="inline-flex min-w-8 items-center justify-center rounded-control border border-dashed border-input-line px-2.5 py-1.5 text-xs font-bold hover:bg-card"
          >
            <span aria-hidden>+</span>
            <span aria-hidden className="hidden min-[1440px]:inline">&nbsp;New tender</span>
          </Link>
        </li>
      </ul>
      {samples.length > 0 && (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          <span className="label-caps text-muted">Test samples</span>
          <ul className="flex min-w-0 max-w-full flex-wrap gap-2">{samples.map(chip)}</ul>
        </div>
      )}
    </nav>
  );
}
