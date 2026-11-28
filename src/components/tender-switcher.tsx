import Link from "next/link";
import type { TenderSummary } from "@/db/queries/tenders";
import { LinkPending } from "./link-pending";

/**
 * One chip per tender (D48); the active one is carbon. Sample tenders sit apart and look secondary: they never
 * count in reports (D22). Every inactive chip shows only its reference (title for screen readers and on hover), so the
 * switcher stays on one line with several tenders and the workspace keeps its first screen (slice 12; since the
 * completed tender, D65, for real tenders too).
 */
export function TenderSwitcher({ tenders, activeId }: { tenders: TenderSummary[]; activeId: string }) {
  const chip = (t: TenderSummary) => {
    const active = t.id === activeId;
    const compact = !active;
    return (
      // From 640 to 1440 px the active chip's title truncates (the full title is the h1 just below), so the samples
      // still fit on the same line and the workspace keeps its first screen at 1280.
      <li key={t.id} className={`min-w-0 max-w-full ${active ? "sm:max-w-[26rem] min-[1440px]:max-w-full" : ""}`}>
        <Link
          href={`/tenders/${t.id}`}
          aria-current={active ? "page" : undefined}
          title={compact ? `${t.reference} — ${t.title}` : undefined}
          className={`inline-flex max-w-full items-center gap-2 rounded-control px-3 py-1.5 text-left text-xs font-bold ${
            active ? "bg-carbon text-on-carbon" : t.isSample ? "border border-dashed border-input-line text-muted hover:bg-card" : "border border-input-line bg-card hover:bg-subtle"
          }`}
        >
          <span className="sm:truncate">
            <span className={`font-black ${active ? "text-accent" : ""}`}>{t.reference}</span>
            <span className={compact ? "sr-only" : "font-medium"}> — {t.title}</span>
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
