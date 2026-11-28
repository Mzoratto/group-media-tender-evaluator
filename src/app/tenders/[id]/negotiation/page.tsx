import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { LogRevisionForm, OpenRoundForm, ReplyForm, RevisionDecision, type FieldChoice, type OriginChoice } from "@/components/negotiation-forms";
import { plural, SavingBlock } from "@/components/negotiation-figures";
import { CountryNote, ScopeBlock, scopeLabel } from "@/components/scope";
import { getBlinding } from "@/db/queries/blinding";
import { getClarificationPrefill, getNegotiation, type OfferNegotiation, type RevisionView, type RoundView } from "@/db/queries/negotiation";
import { formatCalendarDate } from "@/domain/calc";
import { countryCurrency, countryName } from "@/domain/countries";
import { describeFieldValue } from "@/domain/field-display";
import { fieldFormDefaults, fieldFormKind } from "@/domain/field-input";
import { SOURCE_KIND_LABELS } from "@/domain/negotiation";
import { getCurrentUser } from "@/lib/current-user";
import { getCountryView } from "@/lib/tender-country-view";
import { todayInPrague } from "@/lib/today";
import { withCountry } from "@/lib/country-view";
import { COST_FIELD_LOCK_REASON, feedsCostModel } from "@/domain/offer-fields";
import { confirmRevisionAction, logRevisionAction, openRoundAction, recordReplyAction, rejectRevisionAction } from "./actions";

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

const PROCUREMENT_ONLY =
  "Only the procurement role (Petra Valentová, Martin Krejčí) opens negotiation rounds. Switch user at the bottom of the sidebar. The role switcher is not access control.";

const pragueDate = (d: Date): string => formatCalendarDate(todayInPrague(d));

function RevisionStatus({ r }: { r: RevisionView }) {
  if (r.status === "pending") return <span className="pill pill-warn">Pending confirmation</span>;
  if (r.status === "confirmed")
    return <span className="pill pill-ok">{`Confirmed by ${r.decidedByName ?? "unknown"}${r.decidedAt ? ` on ${pragueDate(r.decidedAt)}` : ""}`}</span>;
  return <span className="pill pill-sentence pill-ask">Rejected: {r.decisionNote}</span>;
}

function Round({ round, replyAction, today }: { round: RoundView; replyAction: Parameters<typeof ReplyForm>[0]["action"]; today: string }) {
  return (
    <li className="space-y-2">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-extrabold">Round {round.roundNo}</span>
        <span className="text-muted">
          requested on {formatCalendarDate(round.requestedOn)} by {round.loggedByName}
        </span>
        {round.replyReceivedOn ? (
          <span className="pill pill-ok">Reply received {formatCalendarDate(round.replyReceivedOn)}</span>
        ) : (
          <span className="pill pill-warn">Awaiting reply</span>
        )}
      </p>
      <blockquote className="whitespace-pre-line rounded-control bg-subtle p-3 text-sm">{round.requestText}</blockquote>
      {!round.replyReceivedOn && <ReplyForm action={replyAction} roundNo={round.roundNo} requestedOn={round.requestedOn} today={today} />}
    </li>
  );
}

export default async function NegotiationPage({ params, searchParams }: PageProps<"/tenders/[id]/negotiation">) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const [view, user, { blinder }] = await Promise.all([getCountryView(id, query.country), getCurrentUser(), getBlinding(id)]);
  const country = view.country;
  const [rawAll, rawPrefill] = await Promise.all([
    getNegotiation(id, country),
    one(query.clarification) ? getClarificationPrefill(id, one(query.clarification)) : Promise.resolve(null),
  ]);
  if (!rawAll) notFound();
  // Blind scoring (D53): rounds, request texts, revisions and the prefill are blinded once here.
  const all = blinder.deep(rawAll);
  const prefill = blinder.deep(rawPrefill);
  const offers = all.filter((o) => country === null || o.countries.includes(country));
  const today = todayInPrague();
  const page = { tenderId: id, countryParam: view.param };
  const here = (code: string | null) => country === null || code === null || code === country;
  const noRounds = all.every((o) => o.rounds.length === 0);
  const prefillOffer = prefill ? all.find((o) => o.offerId === prefill.offerId) : undefined;

  const fieldChoices = (o: OfferNegotiation): FieldChoice[] =>
    o.fields
      .filter((f) => here(f.countryCode))
      .map((f) => ({
        id: f.id,
        label: `${f.label} · ${f.countryCode ? countryName(f.countryCode) : scopeLabel("offer")}`,
        kind: fieldFormKind(f.fieldKey),
        currency: f.countryCode ? countryCurrency(f.countryCode) : "EUR",
        defaults: fieldFormDefaults(f.fieldKey, f.value),
        current: describeFieldValue(f.fieldKey, f.value),
      }));

  return (
    <div className="space-y-6">
      <CountryNote note={view.note} />
      <div className="max-w-3xl space-y-2">
        <h2 className="text-lg font-black tracking-tight">Negotiation rounds and revised figures</h2>
        <p className="text-sm text-muted">
          Each round records what was asked of one agency and when its reply came. A revised figure needs a source and a person&apos;s confirmation: until
          then it changes no total. Once confirmed it replaces the offer field, and the old value stays here and in the audit log. Savings compare each
          agency&apos;s current total with its own first offer, on the expected scenario.
        </p>
      </div>

      {prefill && (
        <p role="status" className="rounded-card bg-ask-bg p-3 text-sm text-ask-fg">
          {prefillOffer && (country === null || prefillOffer.countries.includes(country)) ? (
            <>
              Logging a revised figure from {prefillOffer.agencyName}&apos;s reply to: “{prefill.question}”.{" "}
              <Link href={`#log-${prefill.offerId}`} className="underline">
                Go to the form
              </Link>
              {prefill.answeredOn ? "" : " The reply is not recorded yet: record it in the clarifications log first."}
            </>
          ) : (
            "The offer this clarification went to is not in this country view. Switch to all countries to log its revised figure."
          )}
        </p>
      )}

      {offers.length === 0 && (
        <p className="rounded-card border border-dashed border-input-line bg-card p-6 text-sm text-muted">
          {country ? `No offer covers ${countryName(country)}.` : "No offers received yet."}
        </p>
      )}
      {offers.length > 0 && noRounds && (
        <p className="rounded-card border border-dashed border-input-line bg-card p-6 text-sm text-muted">
          No negotiation rounds yet. Open a round with an agency in its card below.
        </p>
      )}

      {offers.map((o) => {
        const awaiting = o.rounds.filter((r) => r.replyReceivedOn === null).length;
        const revisions = o.revisions.filter((r) => here(r.countryCode));
        // In a country view: the country's pending figures and the whole offer's, as the list below shows them.
        const pending = revisions.filter((r) => r.status === "pending").length;
        const isPrefill = prefill?.offerId === o.offerId;
        const origins: OriginChoice[] = [
          ...(isPrefill && prefill ? [{ value: `clarification:${prefill.clarificationId}`, label: `Reply to clarification: ${prefill.question}` }] : []),
          ...o.rounds
            .filter((r) => r.replyReceivedOn !== null)
            .toReversed()
            .map((r) => ({ value: `round:${r.id}`, label: `Round ${r.roundNo}, reply received ${formatCalendarDate(r.replyReceivedOn ?? "")}` })),
        ];
        return (
          <section key={o.offerId} id={`offer-${o.offerId}`} aria-labelledby={`offer-${o.offerId}-name`} className="card space-y-5 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 id={`offer-${o.offerId}-name`} className="text-base font-extrabold">
                {o.agencyName}
              </h3>
              <p className="text-sm text-muted">
                {plural(o.rounds.length, "round")}
                {awaiting > 0 ? ` · ${awaiting} awaiting reply` : ""}
                {pending > 0 ? ` · ${pending} pending confirmation` : ""}
              </p>
            </div>

            {/* The preview shows only where a pending figure is in the view: a Czech figure changes no Polish total. */}
            <SavingBlock
              figures={o.figures}
              country={country && o.countries.includes(country) ? country : null}
              showPreview={pending > 0}
            />
            {country && (
              <ScopeBlock scope="group" active>
                <SavingBlock figures={o.groupFigures} country={null} showPreview={o.revisions.some((r) => r.status === "pending")} />
              </ScopeBlock>
            )}

            {/* A round is stated once per offer: in a country view it stays visible, labelled "Whole offer" (D41). */}
            <ScopeBlock scope="offer" active={country !== null}>
              <div className="space-y-2">
                <h4 className="label-caps text-muted">Rounds</h4>
                {o.rounds.length === 0 ? (
                  <p className="text-sm text-muted">No rounds with {o.agencyName} yet.</p>
                ) : (
                  <ol className="space-y-4 border-l-2 border-line pl-4" aria-label={`Rounds with ${o.agencyName}`}>
                    {o.rounds.map((r) => (
                      <Round key={r.id} round={r} today={today} replyAction={recordReplyAction.bind(null, { ...page, roundId: r.id })} />
                    ))}
                  </ol>
                )}
              </div>
            </ScopeBlock>

            <div className="space-y-2">
              <h4 className="label-caps text-muted">Revised figures</h4>
              {revisions.length === 0 ? (
                <p className="text-sm text-muted">No revised figures{country ? ` for ${countryName(country)} or the whole offer` : ""}.</p>
              ) : (
                <ul className="divide-y divide-line" aria-label={`Revised figures from ${o.agencyName}`}>
                  {revisions.map((r) => {
                    const label = `${r.fieldLabel} · ${r.countryCode ? countryName(r.countryCode) : scopeLabel("offer")}`;
                    return (
                      <li key={r.id} className="space-y-2 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-bold">{label}</p>
                          <RevisionStatus r={r} />
                        </div>
                        <p className="text-sm tabular-nums">
                          <span className="text-muted line-through">{describeFieldValue(r.fieldKey, r.oldValue)}</span> →{" "}
                          <span className="font-extrabold">{describeFieldValue(r.fieldKey, r.newValue)}</span>
                        </p>
                        <p className="text-xs text-muted">
                          {r.origin.kind === "round" ? `Round ${r.origin.roundNo}` : `Reply to clarification: ${r.origin.question}`} ·{" "}
                          {SOURCE_KIND_LABELS[r.sourceKind]}: {r.sourceLabel} · logged by {r.loggedByName} on {pragueDate(r.loggedAt)}
                        </p>
                        {r.status === "pending" && (
                          <RevisionDecision
                            label={label}
                            confirm={confirmRevisionAction.bind(null, { ...page, revisionId: r.id })}
                            reject={rejectRevisionAction.bind(null, { ...page, revisionId: r.id })}
                            blockedReason={feedsCostModel(r.fieldKey) && user.role !== "procurement" ? COST_FIELD_LOCK_REASON : null}
                            commentHref={withCountry(`/tenders/${id}/offers/${o.offerId}?field=${r.offerFieldId}&show=all`, view.param) + "#comments"}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <details className="rounded-control border border-line p-3">
                <summary className="cursor-pointer text-sm font-bold">Open round {(o.rounds.at(-1)?.roundNo ?? 0) + 1}</summary>
                <div className="pt-3">
                  <OpenRoundForm
                    action={openRoundAction.bind(null, { ...page, offerId: o.offerId })}
                    agencyName={o.agencyName}
                    nextRound={(o.rounds.at(-1)?.roundNo ?? 0) + 1}
                    today={today}
                    disabledReason={user.role === "procurement" ? null : PROCUREMENT_ONLY}
                  />
                </div>
              </details>
              <details id={`log-${o.offerId}`} open={isPrefill} className="rounded-control border border-line p-3">
                <summary className="cursor-pointer text-sm font-bold">Log a revised figure</summary>
                <div className="pt-3">
                  {origins.length === 0 ? (
                    <p className="text-sm text-muted">A revised figure comes from a reply. Record the reply to a round first.</p>
                  ) : (
                    <LogRevisionForm
                      key={isPrefill ? prefill?.clarificationId : "rounds"}
                      action={logRevisionAction.bind(null, { ...page, offerId: o.offerId })}
                      agencyName={o.agencyName}
                      fields={fieldChoices(o)}
                      origins={origins}
                      initialFieldId={isPrefill ? (prefill?.offerFieldId ?? null) : null}
                    />
                  )}
                </div>
              </details>
            </div>
          </section>
        );
      })}
    </div>
  );
}
