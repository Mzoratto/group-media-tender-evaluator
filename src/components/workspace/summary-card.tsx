import Link from "next/link";
import { ScopeBlock } from "@/components/scope";
import { formatMoney, formatPct } from "@/domain/calc";
import { type SourceLinks, type Workspace } from "./model";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const showDate = (iso: string): string => dateFormat.format(new Date(`${iso}T00:00:00Z`));

/** Segment colours in criteria order (tokens; text colour chosen for 4.5:1 on each). */
const SEGMENTS = ["bg-carbon text-accent", "bg-series-2 text-on-carbon", "bg-series-3 text-on-carbon", "bg-series-4 text-on-carbon", "bg-accent text-carbon"];

function Tile({ label, href, value, children }: { label: string; href: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 px-4 py-1">
      <p className="label-caps text-muted">{label}</p>
      <Link href={href} className="text-lg font-black tabular-nums underline decoration-line underline-offset-4 hover:decoration-ink">
        {value}
      </Link>
      {children && <span className="block text-xs text-muted">{children}</span>}
    </div>
  );
}

function CriteriaFixed({ ws, links }: { ws: Workspace; links: SourceLinks }) {
  const s = ws.criteriaStatus;
  if (!s) return <span className="text-muted">No evaluation criteria set.</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {s.kind === "before_offers" && <span className="pill pill-ok">Fixed before offers were opened</span>}
      {s.kind === "changed_after_offers" && <span className="pill pill-sentence pill-warn">Criteria changed after offers were received</span>}
      <span className="text-muted">
        {s.kind === "no_offers"
          ? `Fixed on ${showDate(s.fixedOn)}; no offers received yet.`
          : `${s.kind === "changed_after_offers" ? "Last changed" : "Fixed"} on ${showDate(s.fixedOn)}; first offer received ${showDate(s.firstReceivedOn)}.`}{" "}
        <Link href={links.weighted()} className="underline">
          Criteria and weights
        </Link>
      </span>
    </span>
  );
}

/** The summary card (DS2): whole-tender figures, the evaluation weights and what is left to do. */
export function SummaryCard({ ws, links }: { ws: Workspace; links: SourceLinks }) {
  const networks = ws.results.filter((r) => r.kind === "network_alone" && r.totalEur);
  const lowest = networks.reduce<(typeof networks)[number] | null>((best, r) => (best && best.totalEur && r.totalEur && best.totalEur.lte(r.totalEur) ? best : r), null);
  const firstReceived = [...ws.received.map((o) => o.receivedOn)].sort()[0];
  const total = ws.criteria.reduce((n, c) => n + c.weight, 0) || 1;
  const { work } = ws;
  // A new tender (slice 08) has no offers: nothing is incomplete yet.
  const empty = ws.received.length === 0 ? "No offers yet" : "Incomplete";
  return (
    <section aria-labelledby="summary-card-heading" className="card space-y-4 p-5">
      <h2 id="summary-card-heading" className="sr-only">
        Tender summary
      </h2>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <ScopeBlock scope="tender" active={ws.country !== null}>
          <div className="grid gap-y-3 rounded-control border border-line bg-subtle py-2.5 sm:grid-cols-3 sm:divide-x sm:divide-line">
            <Tile label="Lowest network total" href={links.scenarios()} value={lowest?.totalEur ? formatMoney(lowest.totalEur, "EUR") : empty}>
              {ws.networks?.kind === "near_tie" ? `Effectively equal: ${formatPct(ws.networks.diffPct, 2)} apart` : ws.scenario.name}
            </Tile>
            <Tile label="Best mix against it" href={links.scenarios()} value={ws.saving ? formatMoney(ws.saving.savingEur.abs(), "EUR") : empty}>
              {ws.saving ? `${formatPct(ws.saving.savingPct.abs(), 2)} ${ws.saving.savingEur.isNegative() ? "above" : "below"} it` : null}
            </Tile>
            <Tile label="Offers received" href={links.offers()} value={String(ws.received.length)}>
              {firstReceived ? `first on ${showDate(firstReceived)}` : null}
            </Tile>
          </div>
        </ScopeBlock>
        {/* What is left to do, in the view (a country's items and the whole-offer ones). */}
        <div className="rounded-control border border-line px-4 py-2.5 text-sm">
          <p className="label-caps text-muted">Still open</p>
          <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
            <Link href={links.offers()} className="underline">
              {work.fieldsToReview} {work.fieldsToReview === 1 ? "field" : "fields"} to review
            </Link>
            <Link href={links.compliance()} className="underline">
              {work.flags} contract {work.flags === 1 ? "flag" : "flags"}
            </Link>
            <Link href={links.weighted()} className="underline">
              {work.suggestionsWaiting} score {work.suggestionsWaiting === 1 ? "suggestion" : "suggestions"} waiting
            </Link>
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
          <span className="font-extrabold">Evaluation weights</span>
          <CriteriaFixed ws={ws} links={links} />
        </div>
        {/* The bar shows the split; names and weights are in the list below it. */}
        <div aria-hidden className="flex h-7 overflow-hidden rounded-control text-xs font-extrabold">
          {ws.criteria.map((c, i) => (
            <div key={c.id} className={`min-w-0 truncate px-2 py-1.5 ${SEGMENTS[i % SEGMENTS.length]}`} style={{ width: `${(c.weight / total) * 100}%` }}>
              <span className="hidden sm:inline">{c.weight}%</span>
            </div>
          ))}
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Evaluation weights">
          {ws.criteria.map((c, i) => (
            <li key={c.id} className="flex items-center gap-1.5">
              <span aria-hidden className={`inline-block size-2.5 rounded-sm ${SEGMENTS[i % SEGMENTS.length]}`} />
              <Link href={links.criterion(c.id)} className="underline">
                {c.name}
              </Link>
              <span className="font-bold text-ink tabular-nums">{c.weight}%</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
