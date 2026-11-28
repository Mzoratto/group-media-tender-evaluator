import Link from "next/link";
import { answerClarificationAction, addClarificationAction } from "@/app/tenders/[id]/actions";
import { ClarificationAnswerForm, ClarificationQuestionForm } from "@/components/clarification-forms";
import { scopeLabel } from "@/components/scope";
import { getBlinding } from "@/db/queries/blinding";
import { getAskPrefill, getClarificationLog, getClarificationOffers, type ClarificationEntry } from "@/db/queries/clarifications";
import { formatCalendarDate } from "@/domain/calc";
import {
  answerBlocker,
  clarificationScope,
  clarificationState,
  createBlocker,
  fieldSubject,
  inCountryView,
  KIND_LABELS,
  recipientsLine,
  STATE_PILLS,
  TOPIC_LABELS,
} from "@/domain/clarifications";
import { countryName } from "@/domain/countries";
import { getCurrentUser } from "@/lib/current-user";
import { withCountry } from "@/lib/country-view";
import { todayInPrague } from "@/lib/today";

// The clarifications log (slice 12) in the workspace's clarifications view. Bidder questions are answered to every
// bidder at once; requests go to one bidder about its own offer. In a country view: that country's requests, the
// whole-offer requests of offers covering it, and every bidder question (whole tender).

type Props = {
  tenderId: string;
  reference: string;
  country: string | null;
  countryParam: string | null;
  /** `?ask=<offerFieldId>`: prefill the request form for a field the offer does not state. */
  ask: string | undefined;
};

type EntryProps = { c: ClarificationEntry; tenderId: string; country: string | null; countryParam: string | null; role: string; bidders: number; today: string };

function Entry({ c, tenderId, country, countryParam, role, bidders, today }: EntryProps) {
  const state = clarificationState(c);
  const pill = STATE_PILLS[state];
  const scope = clarificationScope(c);
  const blocker = answerBlocker(c.topic, role);
  const request = c.kind === "request_to_bidder";
  return (
    // In a country view, entries not tied to the country say what they belong to (D45).
    <li id={`clarification-${c.id}`} data-scope={country !== null && scope !== "country" ? scope : undefined} className="scroll-mt-4">
      <article aria-labelledby={`clarification-${c.id}-heading`} className="space-y-3 rounded-card border border-line p-4">
        <header className="flex flex-wrap items-center gap-2">
          <h3 id={`clarification-${c.id}-heading`} className="text-base font-black tracking-tight">
            {c.ref}
          </h3>
          <span className="pill pill-dark">{KIND_LABELS[c.kind]}</span>
          <span className="pill pill-dark">{TOPIC_LABELS[c.topic]}</span>
          <span className={`pill ${pill.className}`}>{pill.label}</span>
          {c.topic === "legal" && state !== "answered" && <span className="pill pill-ask">Needs Legal review</span>}
          {country !== null && (
            <span className="label-caps text-muted">{scope === "tender" ? scopeLabel("tender") : scope === "offer" ? scopeLabel("offer") : countryName(c.countryCode ?? "")}</span>
          )}
        </header>

        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="text-muted">{request ? "To" : "Asked by"}</dt>
          <dd>
            {/* A bidder question's asker is stored but never shown. */}
            {request ? `${c.agencyName}${c.fieldKey ? ` · ${fieldSubject(c.fieldKey, c.countryCode)}` : ""}` : "A bidder"}
          </dd>
          <dt className="text-muted">{request ? "Sent on" : "Asked on"}</dt>
          <dd>
            {formatCalendarDate(c.askedOn)}, logged by {c.createdByName}
          </dd>
        </dl>
        <p className="whitespace-pre-line text-sm">
          <span className="label-caps mr-2 text-muted">Question</span>
          {c.question}
        </p>

        {c.answer !== null && (
          <div className="space-y-1 rounded-control bg-subtle p-3 text-sm">
            <p className="whitespace-pre-line">
              <span className="label-caps mr-2 text-muted">{request ? "Reply" : "Answer"}</span>
              {c.answer}
            </p>
            <p className="text-xs text-muted">
              {request ? "Reply recorded by" : "Answered by"} {c.answeredByName} on {formatCalendarDate(c.answeredOn ?? c.askedOn)}.
            </p>
          </div>
        )}
        <p className="text-sm font-medium">{recipientsLine(c)}</p>

        {request && c.answer !== null && (
          <p className="text-sm">
            <Link href={withCountry(`/tenders/${tenderId}/negotiation?clarification=${c.id}`, countryParam)} className="font-medium underline">
              Log the revised figure from this reply
            </Link>{" "}
            <span className="text-muted">It needs a source and a person&apos;s confirmation there; nothing changes until then.</span>
          </p>
        )}

        {c.answer === null && (
          <details className="rounded-card border border-line p-3" open={blocker === null && c.topic === "legal" ? true : undefined}>
            <summary className="cursor-pointer text-sm font-medium">{request ? "Record the bidder's reply" : "Record the answer"}</summary>
            <div className="mt-3">
              <ClarificationAnswerForm
                kind={c.kind}
                legal={c.topic === "legal"}
                action={answerClarificationAction.bind(null, { tenderId, clarificationId: c.id, askedOn: c.askedOn })}
                askedOn={c.askedOn}
                today={today}
                blocker={blocker}
                bidders={bidders}
                label={c.ref}
              />
            </div>
          </details>
        )}
      </article>
    </li>
  );
}

export async function Clarifications({ tenderId, reference, country, countryParam, ask }: Props) {
  const [rawLog, rawOffers, user, rawPrefill, { blinder }] = await Promise.all([
    getClarificationLog(tenderId),
    getClarificationOffers(tenderId),
    getCurrentUser(),
    getAskPrefill(tenderId, ask),
    getBlinding(tenderId),
  ]);
  // Blind scoring (D53): the log, the bidders and the prefill reach the page and the client forms blinded.
  const log = blinder.deep(rawLog);
  const offers = blinder.deep(rawOffers);
  const prefill = blinder.deep(rawPrefill);
  const today = todayInPrague();
  const shown = log.filter((c) => inCountryView(c, country));
  const unanswered = log.filter((c) => c.answer === null).length;
  const blocker = createBlocker(user.role);
  const alreadyAsked = prefill
    ? log.findLast((c) => c.kind === "request_to_bidder" && c.offerId === prefill.offerId && c.fieldKey === prefill.fieldKey && c.countryCode === prefill.countryCode)
    : undefined;
  const add = addClarificationAction.bind(null, tenderId);

  return (
    <section aria-labelledby="clarifications-heading" className="card space-y-4 p-6">
      <div className="space-y-1 border-b border-line pb-4">
        <h2 id="clarifications-heading" className="text-lg font-black tracking-tight">
          Clarifications log ({reference})
        </h2>
        <p className="text-sm text-muted">
          A bidder&apos;s question about the tender is answered to every bidder at the same time. A request to one bidder asks about its own offer and goes to that
          bidder only. Text sent to bidders never holds another bidder&apos;s figures, names or wording.
        </p>
        <p className="text-sm">
          {log.length} {log.length === 1 ? "entry" : "entries"}, {unanswered} waiting for an answer or a reply.
          {country !== null &&
            ` ${countryName(country)} view: ${shown.length} shown, the country's own requests and the entries for the whole tender or a whole offer that covers it.`}
        </p>
      </div>

      <div className="space-y-2">
        <details id="ask-bidder" className="rounded-card border border-line p-3" open={prefill ? true : undefined}>
          <summary className="cursor-pointer text-sm font-medium">{prefill ? `Ask ${prefill.agencyName} to state it` : "Ask a bidder"}</summary>
          <div className="mt-3 space-y-3">
            {alreadyAsked && (
              <p className="rounded-control bg-warn-bg px-3 py-2 text-sm text-warn-fg">
                Already asked in{" "}
                <a href={`#clarification-${alreadyAsked.id}`} className="font-medium underline">
                  {alreadyAsked.ref}
                </a>
                {alreadyAsked.answer === null ? ", still awaiting the reply." : "."}
              </p>
            )}
            <ClarificationQuestionForm
              kind="request_to_bidder"
              action={add}
              offers={offers}
              today={today}
              blocker={blocker}
              prefill={
                prefill
                  ? {
                      offerId: prefill.offerId,
                      fieldKey: prefill.fieldKey,
                      countryCode: prefill.countryCode,
                      subject: fieldSubject(prefill.fieldKey, prefill.countryCode),
                      question: prefill.question,
                    }
                  : null
              }
            />
          </div>
        </details>
        <details className="rounded-card border border-line p-3">
          <summary className="cursor-pointer text-sm font-medium">Add a bidder question</summary>
          <div className="mt-3">
            <ClarificationQuestionForm kind="bidder_question" action={add} offers={offers} today={today} blocker={blocker} />
          </div>
        </details>
      </div>

      {log.length === 0 ? (
        <div className="rounded-control border border-dashed border-input-line bg-subtle p-6 text-center">
          <p className="font-bold">No clarifications logged yet</p>
          <p className="mt-1 text-sm text-muted">When a bidder asks a question, its answer goes to every bidder at once and is listed here with its date.</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted">
          No entry concerns {countryName(country ?? "")}.{" "}
          <Link href={withCountry(`/tenders/${tenderId}?view=clarifications`, "all")} className="underline">
            Show all countries
          </Link>
        </p>
      ) : (
        <ol className="space-y-3" aria-label="Clarifications">
          {shown.map((c) => (
            <Entry key={c.id} c={c} tenderId={tenderId} country={country} countryParam={countryParam} role={user.role} bidders={offers.length} today={today} />
          ))}
        </ol>
      )}
    </section>
  );
}
