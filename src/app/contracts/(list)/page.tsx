import Link from "next/link";
import { connection } from "next/server";
import { ContractList, type ContractItem } from "@/components/contract-list";
import { CountrySwitch } from "@/components/country-switch";
import { listContracts } from "@/db/queries/contracts";
import { DEADLINE_BUCKETS, formatCalendarDate, type DeadlineBucket } from "@/domain/calc";
import { BUCKET_LABELS, contractTimeline } from "@/domain/contracts";
import { COUNTRY_CODES } from "@/domain/countries";
import { resolveCountryView, withCountry } from "@/lib/country-view";
import { getCurrentUser } from "@/lib/current-user";
import { todayInPrague } from "@/lib/today";

// Contract tracker (slice 10): signed contracts ordered by notice deadline, the last day to give notice. "All" groups
// them under their window, the urgent ones first; the other tabs show one window. Counted from today in Prague.
// The country filter (D40 semantics, slice 11) narrows every list and count; `?country=` stays on every link.

const WINDOWS = ["all", "passed", "within_90", "within_180"] as const;
type Window = (typeof WINDOWS)[number];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function ContractsPage({ searchParams }: PageProps<"/contracts">) {
  await connection();
  const query = await searchParams;
  const requested = one(query.window) ?? "all";
  const window: Window = (WINDOWS as readonly string[]).includes(requested) ? (requested as Window) : "all";
  const showArchived = one(query.archived) === "1";
  const added = one(query.added);
  const archivedId = one(query.archivedId);
  const today = todayInPrague();
  const [all, user] = await Promise.all([listContracts(), getCurrentUser()]);
  const view = resolveCountryView(query.country, user.homeCountry, COUNTRY_CODES);

  // Archived contracts never count in the windows; the archived view lists them apart.
  const items: ContractItem[] = all
    .map((c) => ({ ...c, timeline: contractTimeline(c, today) }))
    .sort((a, b) => a.timeline.deadline.localeCompare(b.timeline.deadline) || a.supplier.localeCompare(b.supplier));
  const shown = view.country ? items.filter((c) => c.countryCode === view.country) : items;
  const active = shown.filter((c) => !c.archived);
  const archived = shown.filter((c) => c.archived);
  const inBucket = (b: DeadlineBucket) => active.filter((c) => c.timeline.bucket === b);
  const counts: Record<Window, number> = { all: active.length, passed: inBucket("passed").length, within_90: inBucket("within_90").length, within_180: inBucket("within_180").length };
  const tabLabel: Record<Window, string> = { all: "All", passed: BUCKET_LABELS.passed, within_90: BUCKET_LABELS.within_90, within_180: BUCKET_LABELS.within_180 };
  const href = (w: Window, withArchived = showArchived) => {
    const params = new URLSearchParams();
    if (w !== "all") params.set("window", w);
    if (withArchived) params.set("archived", "1");
    const s = params.toString();
    return withCountry(s ? `/contracts?${s}` : "/contracts", view.param);
  };
  const addedContract = added ? items.find((c) => c.id === added) : undefined;
  const archivedContract = archivedId ? items.find((c) => c.id === archivedId) : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl space-y-2">
          <h1 className="text-3xl font-black tracking-tight">Contracts</h1>
          <p className="text-sm text-muted">
            Signed contracts and their notice deadlines: the last day to give notice is the end date minus the notice period. Counted from today,{" "}
            {formatCalendarDate(today)} (Prague).
          </p>
        </div>
        <Link href={withCountry("/contracts/new", view.param)} className="btn btn-primary">
          Add contract
        </Link>
      </div>

      <CountrySwitch countries={[...COUNTRY_CODES]} homeCountry={user.homeCountry} />
      {view.note && (
        <p role="status" className="text-sm text-muted">
          {one(query.country)} is not a country code: showing all countries.
        </p>
      )}

      {addedContract && (
        <p role="status" className="rounded-control bg-ok-bg px-3 py-2 text-sm font-bold text-ok-fg">
          Added {addedContract.supplier}. {addedContract.timeline.summary}.
        </p>
      )}
      {archivedContract && (
        <p role="status" className="rounded-control bg-ok-bg px-3 py-2 text-sm font-bold text-ok-fg">
          Archived {archivedContract.supplier}. It no longer counts in the windows;{" "}
          <Link href={withCountry(`/contracts/${archivedContract.id}`, view.param)} className="underline">
            open it to restore it
          </Link>
          .
        </p>
      )}

      <nav aria-label="Notice deadline window" className="flex flex-wrap gap-1.5">
        {WINDOWS.map((w) => (
          <Link
            key={w}
            href={href(w)}
            aria-current={w === window ? "page" : undefined}
            className={`flex items-center gap-2 rounded-control px-3 py-1.5 text-sm font-bold ${w === window ? "bg-carbon text-on-carbon" : "btn-secondary"}`}
          >
            {tabLabel[w]}
            <span className={`rounded-full px-2 text-label font-extrabold tabular-nums ${w === window ? "bg-on-carbon text-carbon" : "bg-subtle"}`}>{counts[w]}</span>
          </Link>
        ))}
      </nav>

      {window === "all" ? (
        active.length === 0 ? (
          <p className="card border-dashed p-6 text-sm text-muted">No contracts yet. Add the first one to track its notice deadline.</p>
        ) : (
          DEADLINE_BUCKETS.map((b) => {
            const list = inBucket(b);
            if (list.length === 0) return null;
            return (
              <section key={b} aria-labelledby={`bucket-${b}`} className="space-y-3">
                <h2 id={`bucket-${b}`} className="text-base font-extrabold">
                  {BUCKET_LABELS[b]} <span className="text-muted">· {list.length}</span>
                </h2>
                <ContractList items={list} label={BUCKET_LABELS[b]} highlightId={added} countryParam={view.param} />
              </section>
            );
          })
        )
      ) : inBucket(window).length === 0 ? (
        <p className="card border-dashed p-6 text-sm text-muted">No contracts with a notice deadline in this window.</p>
      ) : (
        <ContractList items={inBucket(window)} label={tabLabel[window]} highlightId={added} countryParam={view.param} />
      )}

      <section aria-labelledby="archived-contracts" className="space-y-3 border-t border-line pt-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="archived-contracts" className="text-base font-extrabold">
            Archived <span className="text-muted">· {archived.length}</span>
          </h2>
          <Link href={href(window, !showArchived)} className="text-sm underline">
            {showArchived ? "Hide archived contracts" : "Show archived contracts"}
          </Link>
        </div>
        {showArchived &&
          (archived.length === 0 ? (
            <p className="text-sm text-muted">No archived contracts.</p>
          ) : (
            <ContractList items={archived} label="Archived contracts" countryParam={view.param} />
          ))}
      </section>
    </div>
  );
}
