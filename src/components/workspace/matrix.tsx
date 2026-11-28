import Link from "next/link";
import { FlagBadge } from "@/components/flag-badge";
import { LocalAndEur } from "@/components/local-and-eur";
import type { HandCell } from "@/db/queries/scoring";
import { formatDecimal, formatMoney, formatPct, formatScore } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import { describeFieldValue } from "@/domain/field-display";
import { countryHeadline, offerHeadline } from "@/domain/offer-summary";
import { sectionWeights } from "@/domain/workspace";
import { provenanceText } from "@/domain/provenance";
import { matrixMinWidth } from "@/lib/matrix-width";
import { fieldOf, priceFieldOf, weightedOf, type SourceLinks, type Workspace, type WorkspaceOffer } from "./model";
import { DrawerTrigger } from "./offer-drawer";

const cell = "px-4 py-3.5 align-top";
const valueLink = "font-bold underline decoration-input-line underline-offset-4 hover:decoration-ink";

/** Bidder tile: the first two letters of the name (decorative; the name is beside it). */
export const bidderCode = (name: string): string => name.slice(0, 2).toUpperCase();

export const bidderSub = (o: Pick<WorkspaceOffer, "scope" | "countries" | "homeCountry">): string =>
  o.scope === "group" ? `Group-wide network · ${o.countries.length} ${o.countries.length === 1 ? "country" : "countries"}` : `Local agency · ${countryName(o.homeCountry ?? "")}`;

/** D28: which source produced the offer's fields and which its flags, as two short lines. */
export function Provenance({ o, className }: { o: WorkspaceOffer; className: string }) {
  const text = provenanceText(o.summary.extractionLabel, o.summary.provenance);
  return (
    <span className={`block text-xs ${className}`}>
      <span className="block">{text.fields}</span>
      <span className="block">{text.flags}</span>
    </span>
  );
}

/** "Effectively equal on score" with the gap, for offers within the score tolerance (D24); never a rank. */
export function scoreNote(ws: Workspace, o: WorkspaceOffer): string | null {
  const s = ws.scores;
  if (ws.country !== null || s?.kind !== "near_tie" || !s.withinTolerance.includes(o.offerId)) return null;
  const best = ws.offers.find((x) => x.offerId === s.bestId);
  const mine = weightedOf(o, null);
  const top = best ? weightedOf(best, null) : null;
  if (!mine || !top) return null;
  return `Effectively equal on score: ${formatScore(o.offerId === s.bestId ? s.diffPoints : top.minus(mine))} points apart`;
}

/** "Effectively equal" on cost with the gap, for the two group-wide networks within the tolerance (D24). */
export function costNote(ws: Workspace, o: WorkspaceOffer): string | null {
  const n = ws.networks;
  if (ws.country !== null || n?.kind !== "near_tie" || (o.offerId !== n.bestId && o.offerId !== n.nextId)) return null;
  return `Effectively equal on cost: ${formatPct(n.diffPct, 2)} apart`;
}

function RowHead({ label, note, wholeOffer, ws }: { label: string; note?: string; wholeOffer?: boolean; ws: Workspace }) {
  return (
    <th scope="row" className="sticky left-0 z-10 w-36 bg-card px-4 py-3.5 text-left align-top font-bold sm:w-40">
      {label}
      {note && <span className="block text-xs font-normal text-muted">{note}</span>}
      {wholeOffer && ws.country && <span className="label-caps mt-1 block text-muted">Whole offer</span>}
    </th>
  );
}

/** A row; whole-offer rows are marked so a country view says what they belong to (D45). */
function Row({ ws, wholeOffer, children }: { ws: Workspace; wholeOffer?: boolean; children: React.ReactNode }) {
  return <tr data-scope={wholeOffer && ws.country ? "offer" : undefined}>{children}</tr>;
}

function Section({ ws, title, children }: { ws: Workspace; title: string; children: React.ReactNode }) {
  return (
    <tbody className="divide-y divide-line">
      <tr>
        <th scope="rowgroup" colSpan={ws.offers.length + 1} className="section-bar text-left">
          {/* Sticks to the left edge and wraps within the screen while the table scrolls sideways. */}
          <span className="sticky left-4 inline-block max-w-[calc(100vw-5rem)] whitespace-normal">{title}</span>
        </th>
      </tr>
      {children}
    </tbody>
  );
}

function FieldValue({ o, fieldKey, links }: { o: WorkspaceOffer; fieldKey: string; links: SourceLinks }) {
  const field = fieldOf(o.summary, fieldKey);
  if (!field) return <span className="text-muted">Not in this offer</span>;
  const flags = o.flags.filter((f) => f.sourceFieldId === field.id);
  return (
    <div className="space-y-1.5">
      <Link href={links.field(o.offerId, field)} className={`${valueLink} ${field.verification === "not_stated" ? "text-muted" : ""}`}>
        {field.verification === "not_stated" ? "Not stated in the offer" : describeFieldValue(field.fieldKey, field.value)}
      </Link>
      {flags.map((f) => (
        <div key={f.key}>
          <FlagBadge flag={f} />
        </div>
      ))}
      {field.reviewStatus === "pending" && <span className="pill pill-warn">Needs review</span>}
    </div>
  );
}

function HandValue({ hand, href }: { hand: HandCell | undefined; href: string }) {
  const agg = hand?.aggregate;
  return (
    <div className="space-y-1">
      <Link href={href} className={`${valueLink} tabular-nums`}>
        {agg ? `${formatDecimal(agg.mean, 2)} / 5` : "Not scored yet"}
      </Link>
      {agg && (
        <span className="block text-xs text-muted">
          {agg.n} {agg.n === 1 ? "scorer" : "scorers"} · spread {agg.spread}
        </span>
      )}
      {hand?.suggestion?.status === "pending" && <span className="pill pill-sentence pill-warn block w-fit">Suggestion waiting: does not count</span>}
    </div>
  );
}

function CostValue({ ws, o, links }: { ws: Workspace; o: WorkspaceOffer; links: SourceLinks }) {
  if (ws.cost === "raw") {
    const field = ws.country ? priceFieldOf(o.summary, ws.country) : fieldOf(o.summary, "pricing_model");
    const headline = ws.country ? countryHeadline(o.summary.fields, ws.country) : offerHeadline(o.summary.fields, o.summary.countries);
    return (
      <div className="space-y-1">
        <Link href={links.field(o.offerId, field)} className={valueLink}>
          {headline}
        </Link>
        <span className="block text-xs text-muted">As quoted, before normalisation</span>
      </div>
    );
  }
  if (ws.country) {
    return (
      <Link href={links.cost(o.offerId)} className="block underline decoration-input-line underline-offset-4 hover:decoration-ink">
        <LocalAndEur cost={o.costs.byCountry[ws.country]} />
      </Link>
    );
  }
  const group = o.costs.group;
  const note = costNote(ws, o);
  return (
    <div className="space-y-1">
      {group.totalEur ? (
        <Link href={links.cost(o.offerId)} className={`${valueLink} text-base font-black tabular-nums`}>
          {formatMoney(group.totalEur, "EUR")}
        </Link>
      ) : (
        <Link href={links.cost(o.offerId)} className="pill pill-warn">
          Incomplete ({group.completeCount}/{group.countryCount} countries)
        </Link>
      )}
      <span className="block text-xs text-muted">
        {o.scope === "local" ? `${countryName(o.homeCountry ?? "")} only` : `Sum of ${group.countryCount} countries`}
      </span>
      {note && <span className="pill pill-sentence pill-ask block w-fit">{note}</span>}
    </div>
  );
}

/** The comparison matrix (DS2): every value links to its quoted passage, or to its formula and rate. */
export function Matrix({ ws, links }: { ws: Workspace; links: SourceLinks }) {
  const weights = sectionWeights(ws.criteria);
  const quality = ws.criteria.filter((c) => c.kind === "quality");
  const terms = ws.criteria.filter((c) => c.kind === "commercial" && c.method === "hand_scored");
  const t = ws.tender;
  return (
    <div className="card table-scroll">
      <table className={`w-full table-fixed text-sm ${matrixMinWidth(ws.offers.length)}`} aria-label="Comparison matrix">
        <caption className="sr-only">
          {ws.scenario.name}; {ws.cost === "raw" ? "raw quotes" : "normalised annual cost"}
          {ws.country ? `; ${countryName(ws.country)}` : ""}
        </caption>
        <thead className="bg-subtle text-left">
          <tr>
            <th scope="col" className="sticky left-0 z-10 w-36 bg-subtle px-4 py-3.5 text-left align-top sm:w-40">
              {/* The section's heading (D51: offers received, never "admitted" until an exclusion feature exists). */}
              <h2 id="offers-heading" className="text-base font-black tracking-tight">
                Offers received
              </h2>
              <span className="mt-1 block text-xs font-normal text-muted">Open a bidder for its detail. Every value opens its source.</span>
            </th>
            {ws.offers.map((o) => (
              <th key={o.offerId} scope="col" className={`${cell} font-normal`}>
                <DrawerTrigger offerId={o.offerId} className="flex items-center gap-3 rounded-control text-left">
                  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-control bg-carbon text-xs font-black text-accent">
                    {bidderCode(o.agencyName)}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-extrabold underline underline-offset-4">{o.agencyName}</span>
                    <span className="block text-xs text-muted">{bidderSub(o)}</span>
                  </span>
                </DrawerTrigger>
                <Link href={links.offer(o.offerId)} className={`pill mt-2 ${o.fieldsToReview ? "pill-warn" : "pill-ok"}`}>
                  {o.fieldsToReview ? `${o.fieldsToReview} ${o.fieldsToReview === 1 ? "field" : "fields"} to review` : "All fields reviewed"}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          <Row ws={ws}>
            <RowHead ws={ws} label="Weighted score" note={ws.country ? `In ${countryName(ws.country)}, out of 100` : "Out of 100, budget-weighted"} />
            {ws.offers.map((o) => {
              const score = weightedOf(o, ws.country);
              const note = scoreNote(ws, o);
              return (
                <td key={o.offerId} className={cell}>
                  <Link href={links.weighted()} className={`${valueLink} text-xl font-black tabular-nums`}>
                    {score ? formatScore(score) : "Incomplete"}
                  </Link>
                  {note && <span className="pill pill-sentence pill-ask mt-1 block w-fit">{note}</span>}
                  {!ws.country && o.scope === "local" && <span className="block text-xs text-muted">Scored on {countryName(o.homeCountry ?? "")} only</span>}
                </td>
              );
            })}
          </Row>
        </tbody>
        <Section ws={ws} title={`1. Commercial: cost and how the agency is paid · price ${weights.price}%`}>
          <Row ws={ws}>
            <RowHead
              ws={ws}
              label={ws.cost === "raw" ? "Raw quote" : "Normalised annual cost"}
              note={ws.cost === "raw" ? "The pricing as the agency states it" : `${ws.scenario.name}, EUR${ws.country ? ` and ${countryName(ws.country)}'s currency` : ""}`}
            />
            {ws.offers.map((o) => (
              <td key={o.offerId} className={cell}>
                <CostValue ws={ws} o={o} links={links} />
              </td>
            ))}
          </Row>
          <Row ws={ws} wholeOffer>
            <RowHead ws={ws} label="Pricing model" wholeOffer />
            {ws.offers.map((o) => (
              <td key={o.offerId} className={cell}>
                <FieldValue o={o} fieldKey="pricing_model" links={links} />
              </td>
            ))}
          </Row>
          <Row ws={ws} wholeOffer>
            <RowHead ws={ws} label="Rebates" note="Volume rebates from media owners" wholeOffer />
            {ws.offers.map((o) => (
              <td key={o.offerId} className={cell}>
                <FieldValue o={o} fieldKey="rebate_pass_back" links={links} />
              </td>
            ))}
          </Row>
        </Section>
        <Section ws={ws} title={`2. Quality: scored 1 to 5 by named people · ${weights.quality}%`}>
          {quality.map((c) => (
            <Row key={c.id} ws={ws} wholeOffer>
              <RowHead ws={ws} label={`${c.name} (${c.weight}%)`} wholeOffer />
              {ws.offers.map((o) => (
                <td key={o.offerId} className={cell}>
                  <HandValue hand={o.scoring?.hand[c.id]} href={links.criterion(c.id)} />
                </td>
              ))}
            </Row>
          ))}
        </Section>
        <Section ws={ws} title={`3. Terms: what the offer states against what was requested · ${weights.terms}%`}>
          {terms.map((c) => (
            <Row key={c.id} ws={ws} wholeOffer>
              <RowHead ws={ws} label={`${c.name} (${c.weight}%)`} note="Scored 1 to 5" wholeOffer />
              {ws.offers.map((o) => (
                <td key={o.offerId} className={cell}>
                  <HandValue hand={o.scoring?.hand[c.id]} href={links.criterion(c.id)} />
                </td>
              ))}
            </Row>
          ))}
          {[
            { key: "payment_days", label: "Payment terms", note: `Requested: ${t.requestedPaymentDays} days` },
            { key: "termination", label: "Term and renewal", note: `Requested: notice of at most ${t.maxNoticeDays} days` },
            { key: "audit_rights", label: "Audit rights", note: t.auditRightsRequired ? "Requested: required" : "Not required" },
            { key: "ip_ownership", label: "Creative work and data", note: "Who owns them" },
          ].map((r) => (
            <Row key={r.key} ws={ws} wholeOffer>
              <RowHead ws={ws} label={r.label} note={r.note} wholeOffer />
              {ws.offers.map((o) => (
                <td key={o.offerId} className={cell}>
                  <FieldValue o={o} fieldKey={r.key} links={links} />
                </td>
              ))}
            </Row>
          ))}
          <Row ws={ws}>
            <RowHead ws={ws} label="Contract flags" note={ws.country ? `${countryName(ws.country)} and whole offer` : "Terms to negotiate and open questions"} />
            {ws.offers.map((o) => (
              <td key={o.offerId} className={cell}>
                <Link href={links.compliance()} className={`${valueLink} tabular-nums`}>
                  {o.flags.length} {o.flags.length === 1 ? "flag" : "flags"}
                </Link>
              </td>
            ))}
          </Row>
        </Section>
        <tbody className="divide-y divide-line">
          {/* D28: which model produced each offer's fields and which its flag suggestions. */}
          <tr>
            <th scope="row" className="sticky left-0 z-10 w-36 bg-card px-4 py-3.5 text-left align-top font-bold sm:w-40">
              Extracted by
              <span className="block text-xs font-normal text-muted">The source of the fields and of the flags</span>
            </th>
            {ws.offers.map((o) => (
              <td key={o.offerId} className={cell}>
                <Link href={links.offer(o.offerId)} className="block underline decoration-input-line underline-offset-4 hover:decoration-ink">
                  <Provenance o={o} className="text-muted" />
                </Link>
              </td>
            ))}
          </tr>
          <tr className="bg-subtle">
            <th scope="row" className="sticky left-0 z-10 bg-subtle px-4 py-3.5 text-left font-extrabold">
              Offer detail
            </th>
            {ws.offers.map((o) => (
              <td key={o.offerId} className={cell}>
                <DrawerTrigger offerId={o.offerId} label={`Inspect offer: ${o.agencyName}`} className="btn btn-accent w-full">
                  Inspect offer
                </DrawerTrigger>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
