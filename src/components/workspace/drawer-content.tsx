import Link from "next/link";
import { SourceQuote } from "@/components/field-status";
import { FlagBadge, LegalReviewPill } from "@/components/flag-badge";
import { LocalAndEur } from "@/components/local-and-eur";
import { plural, savingText } from "@/components/negotiation-figures";
import { ScopeBlock } from "@/components/scope";
import { formatCalendarDate, formatDecimal, formatMoney, formatScore } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { describeFieldValue } from "@/domain/field-display";
import { countryHeadline, offerHeadline } from "@/domain/offer-summary";
import { costNote, bidderSub, Provenance, scoreNote } from "./matrix";
import { fieldOf, priceFieldOf, weightedOf, type SourceLinks, type Workspace, type WorkspaceOffer } from "./model";
import { DrawerClose } from "./offer-drawer";

/** The latest round, the saving against the agency's own first offer and the revised figures waiting (slice 12). */
function NegotiationSection({ ws, o, links }: { ws: Workspace; o: WorkspaceOffer; links: SourceLinks }) {
  const n = o.negotiation;
  if (!n) return null;
  const latest = n.rounds.at(-1);
  // In a country view: that country's pending figures and the whole offer's.
  const pending = n.revisions.filter((r) => r.status === "pending" && (ws.country === null || r.countryCode === null || r.countryCode === ws.country)).length;
  const saving = n.figures.saving;
  const where = ws.country ? ` in ${countryName(ws.country)}` : "";
  return (
    <section className="space-y-2">
      <Heading>Negotiation</Heading>
      {/* A round is stated once per offer (D41): in a country view it is labelled "Whole offer". */}
      <ScopeBlock scope="offer" active={ws.country !== null}>
        {latest ? (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold">Round {latest.roundNo}</span>
            <span className="text-muted">requested on {formatCalendarDate(latest.requestedOn)}</span>
            {latest.replyReceivedOn ? (
              <span className="pill pill-ok">Reply received {formatCalendarDate(latest.replyReceivedOn)}</span>
            ) : (
              <span className="pill pill-warn">Awaiting reply</span>
            )}
          </p>
        ) : (
          <p className="text-sm text-muted">No negotiation rounds yet.</p>
        )}
      </ScopeBlock>
      <p className="text-sm">
        {!n.figures.hasConfirmed
          ? "No confirmed revisions yet."
          : saving.comparable
            ? `Saving against the first offer${where} · expected scenario: ${savingText(saving)}`
            : `Saving against the first offer${where} · expected scenario: ${saving.reason}`}
      </p>
      {pending > 0 && <p className="pill pill-warn">{plural(pending, "revised figure")} pending confirmation</p>}
      <p>
        <Link href={links.negotiation(o.offerId)} className="text-sm underline">
          Open Negotiation
        </Link>
      </p>
    </section>
  );
}

const TERMS: [string, string][] = [
  ["pricing_model", "Pricing model"],
  ["rebate_pass_back", "Rebates"],
  ["payment_days", "Payment terms"],
  ["termination", "Term and renewal"],
  ["audit_rights", "Audit rights"],
  ["ip_ownership", "Creative work and data"],
];

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 px-3">
      <p className="text-xs text-muted">{label}</p>
      <div className="text-sm font-extrabold tabular-nums">{children}</div>
    </div>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="label-caps text-muted">{children}</h3>;
}

/** One offer's read-only detail (DS2): figures with their sources, the committee's scores and comments, and the flags. */
export function DrawerContent({ ws, o, links }: { ws: Workspace; o: WorkspaceOffer; links: SourceLinks }) {
  const score = weightedOf(o, ws.country);
  const note = scoreNote(ws, o) ?? costNote(ws, o);
  const price = ws.country ? priceFieldOf(o.summary, ws.country) : fieldOf(o.summary, "pricing_model");
  const hand = ws.criteria.filter((c) => c.method === "hand_scored");
  return (
    <div className="flex min-h-full flex-col">
      <header className="on-carbon flex items-start justify-between gap-3 bg-carbon px-6 py-5 text-on-carbon">
        <div className="min-w-0">
          <p className="label-caps text-accent">
            Weighted score {score ? `${formatScore(score)} / 100` : "incomplete"}
            {ws.country ? ` in ${countryName(ws.country)}` : ""}
          </p>
          <h2 id={`drawer-${o.offerId}-title`} className="mt-1 text-xl font-black">
            {o.agencyName}
          </h2>
          <p className="text-xs text-on-carbon-muted">{bidderSub(o)}</p>
          <Provenance o={o} className="mt-1 text-on-carbon-muted" />
          {note && <p className="mt-2 text-xs font-bold text-on-carbon">{note}</p>}
        </div>
        <DrawerClose className="btn shrink-0 bg-carbon-raised text-on-carbon" />
      </header>

      <div className="flex flex-col gap-6 p-6">
        <div className="grid gap-y-2 divide-line rounded-control border border-line bg-subtle py-3 sm:grid-cols-3 sm:divide-x">
          <Tile label={ws.country ? `Annual cost in ${countryName(ws.country)}` : "Normalised annual cost"}>
            <Link href={links.cost(o.offerId)} className="underline">
              {ws.country ? (
                <LocalAndEur cost={o.costs.byCountry[ws.country]} />
              ) : o.costs.group.totalEur ? (
                formatMoney(o.costs.group.totalEur, "EUR")
              ) : (
                "Incomplete"
              )}
            </Link>
          </Tile>
          <Tile label="Fields to review">
            <Link href={links.offer(o.offerId)} className="underline">
              {o.fieldsToReview}
            </Link>
          </Tile>
          <Tile label="Contract flags">
            <Link href={links.compliance()} className="underline">
              {o.flags.length}
            </Link>
          </Tile>
        </div>

        <section className="space-y-2">
          <Heading>Pricing as quoted</Heading>
          <p className="font-bold">{ws.country ? countryHeadline(o.summary.fields, ws.country) : offerHeadline(o.summary.fields, o.summary.countries)}</p>
          {price && <SourceQuote quote={price.sourceQuote} location={price.sourceLocation} />}
          <Link href={links.field(o.offerId, price)} className="text-sm underline">
            Open the passage in the offer review
          </Link>
        </section>

        <NegotiationSection ws={ws} o={o} links={links} />

        <section className="space-y-3" data-scope={ws.country ? "offer" : undefined}>
          <Heading>Terms{ws.country ? " · whole offer" : ""}</Heading>
          <dl className="space-y-3">
            {TERMS.map(([key, label]) => {
              const f = fieldOf(o.summary, key);
              if (!f) return null;
              const flags = o.flags.filter((x) => x.sourceFieldId === f.id);
              return (
                <div key={key} className="rounded-control border border-line p-3">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="space-y-1.5">
                    <Link href={links.field(o.offerId, f)} className={`font-bold underline ${f.verification === "not_stated" ? "text-muted" : ""}`}>
                      {f.verification === "not_stated" ? "Not stated in the offer" : describeFieldValue(f.fieldKey, f.value)}
                    </Link>
                    <SourceQuote quote={f.sourceQuote} location={f.sourceLocation} />
                    {flags.map((x) => (
                      <div key={x.key}>
                        <FlagBadge flag={x} />
                      </div>
                    ))}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>

        <section className="space-y-3" data-scope={ws.country ? "offer" : undefined}>
          <Heading>Committee scores and comments{ws.country ? " · whole offer" : ""}</Heading>
          {hand.map((c) => {
            const cell = o.scoring?.hand[c.id];
            return (
              <div key={c.id} className="space-y-2 rounded-control border border-line bg-subtle p-3">
                <p className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <Link href={links.criterion(c.id)} className="font-extrabold underline">
                    {c.name} ({c.weight}%)
                  </Link>
                  <span className="tabular-nums text-muted">{cell?.aggregate ? `mean ${formatDecimal(cell.aggregate.mean, 2)} / 5` : "not scored yet"}</span>
                </p>
                {cell?.entries.map((e) => (
                  <div key={e.scorerId} className="flex gap-3 text-sm">
                    <span className="shrink-0 rounded-md bg-carbon px-2 py-0.5 text-xs font-black text-accent tabular-nums">{e.score} / 5</span>
                    <span>
                      <span className="font-bold">{e.scorerName}</span>
                      {e.fromSuggestion ? " (accepted suggestion)" : ""}: <span className="text-muted">{e.comment}</span>
                    </span>
                  </div>
                ))}
                {cell?.suggestion?.status === "pending" && (
                  <p className="pill pill-sentence pill-warn">Suggestion {cell.suggestion.suggestedScore} waiting: does not count until a person accepts or changes it</p>
                )}
              </div>
            );
          })}
        </section>

        <section className="space-y-3">
          <Heading>Contract flags{ws.country ? ` · ${countryName(ws.country)} and whole offer` : ""}</Heading>
          {o.flags.length === 0 ? (
            <p className="text-sm text-muted">No flags.</p>
          ) : (
            <ul className="space-y-2">
              {o.flags.map((f) => (
                <li key={f.key} className="space-y-1 text-sm">
                  <span className="flex flex-wrap items-center gap-2">
                    <FlagBadge flag={f} />
                    <LegalReviewPill review={f.review} />
                  </span>
                  <span className="block">{f.detail}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href={links.compliance()} className="text-sm underline">
            Open Compliance for Legal review
          </Link>
        </section>

        <p className="text-xs text-muted">Read only. Scores, reviews and Legal decisions are made on their own pages, under the acting user&apos;s name.</p>
      </div>
    </div>
  );
}
