"use client";

import { useActionState, useId } from "react";
import { CLARIFICATION_TOPICS, MAX_ANSWER_CHARS, MAX_QUESTION_CHARS, TOPIC_LABELS, type ClarificationKind } from "@/domain/clarifications";
import { IDLE, type FormState } from "@/lib/form-state";
import { describedBy, FieldError, fieldId, type Ctx } from "./form-fields";

// Clarifications log forms (slice 12). Uncontrolled: React resets a form after its action runs, so a saved form
// starts again from its defaults and a refused one re-shows what was typed (FormState.values). The server validates
// everything again; the role checks and the bidder-text check are in the mutations.

type Action = (prev: FormState, data: FormData) => Promise<FormState>;
type Offer = { offerId: string; agencyName: string };

function Status({ state }: { state: FormState }) {
  const fieldErrors = state.status === "error" && state.errors && Object.keys(state.errors).length > 0;
  return (
    <p role="status" aria-live="polite" className="text-sm">
      {state.status === "error" && !fieldErrors && <span className="font-bold text-danger">{state.message}</span>}
      {state.status === "error" && fieldErrors && <span className="font-bold text-danger">Nothing was saved: see the marked field.</span>}
      {state.status === "saved" && <span className="font-bold text-ok-fg">{state.message}</span>}
    </p>
  );
}

function Blocked({ reason }: { reason: string | null }) {
  if (!reason) return null;
  return <p className="rounded-control bg-ask-bg px-3 py-2 text-sm text-ask-fg">{reason}</p>;
}

function TextArea({ ctx, name, label, defaultValue, maxLength, hint }: { ctx: Ctx; name: string; label: string; defaultValue: string; maxLength: number; hint?: string }) {
  const hintId = hint ? `${fieldId(ctx, name)}-hint` : undefined;
  return (
    <div className="space-y-1">
      <label htmlFor={fieldId(ctx, name)} className="label-caps block text-muted">
        {label}
      </label>
      <textarea
        id={fieldId(ctx, name)}
        name={name}
        defaultValue={defaultValue}
        rows={3}
        maxLength={maxLength}
        aria-invalid={ctx.errors[name] ? true : undefined}
        aria-describedby={describedBy(ctx, name, hintId)}
        className="field"
      />
      {hint && (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      )}
      <FieldError ctx={ctx} name={name} />
    </div>
  );
}

function DateField({ ctx, name, label, defaultValue, min, max }: { ctx: Ctx; name: string; label: string; defaultValue: string; min?: string; max: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={fieldId(ctx, name)} className="label-caps block text-muted">
        {label}
      </label>
      <input
        id={fieldId(ctx, name)}
        name={name}
        type="date"
        defaultValue={defaultValue}
        min={min}
        max={max}
        aria-invalid={ctx.errors[name] ? true : undefined}
        aria-describedby={describedBy(ctx, name)}
        className="field"
      />
      <FieldError ctx={ctx} name={name} />
    </div>
  );
}

function Select({ ctx, name, label, defaultValue, options }: { ctx: Ctx; name: string; label: string; defaultValue: string; options: [string, string][] }) {
  return (
    <div className="space-y-1">
      <label htmlFor={fieldId(ctx, name)} className="label-caps block text-muted">
        {label}
      </label>
      <select
        id={fieldId(ctx, name)}
        name={name}
        defaultValue={defaultValue}
        aria-invalid={ctx.errors[name] ? true : undefined}
        aria-describedby={describedBy(ctx, name)}
        className="field"
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      <FieldError ctx={ctx} name={name} />
    </div>
  );
}

const TOPIC_OPTIONS: [string, string][] = [["", "Choose a topic…"], ...CLARIFICATION_TOPICS.map((t): [string, string] => [t, TOPIC_LABELS[t]])];

export type QuestionPrefill = { offerId: string; fieldKey: string; countryCode: string | null; subject: string; question: string };

/** Log a bidder's question, or ask one bidder about its own offer. Procurement only (the reason shows otherwise). */
export function ClarificationQuestionForm({
  kind,
  action,
  offers,
  today,
  blocker,
  prefill,
}: {
  kind: ClarificationKind;
  action: Action;
  offers: Offer[];
  today: string;
  /** Why this user cannot log entries; null when they can. */
  blocker: string | null;
  prefill?: QuestionPrefill | null;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const ctx: Ctx = { base: useId(), errors: state.status === "error" ? (state.errors ?? {}) : {} };
  const v = (name: string, fallback: string) => state.values?.[name] ?? fallback;
  const request = kind === "request_to_bidder";
  return (
    <form action={formAction} className="space-y-4" aria-label={request ? "Ask a bidder" : "Add a bidder question"} noValidate>
      <Blocked reason={blocker} />
      <fieldset disabled={blocker !== null} className="space-y-4">
        <legend className="sr-only">{request ? "Request to one bidder" : "Bidder question"}</legend>
        <input type="hidden" name="kind" value={kind} />
        {request && prefill && (
          <>
            <input type="hidden" name="fieldKey" value={prefill.fieldKey} />
            <input type="hidden" name="countryCode" value={prefill.countryCode ?? ""} />
            <p className="text-sm">
              About: <span className="font-bold">{prefill.subject}</span>, not stated in the offer.
            </p>
          </>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Select
            ctx={ctx}
            name="offerId"
            label={request ? "Bidder asked" : "Asked by (never shown to other bidders)"}
            defaultValue={v("offerId", prefill?.offerId ?? "")}
            options={[["", request ? "Choose a bidder…" : "Not recorded"], ...offers.map((o): [string, string] => [o.offerId, o.agencyName])]}
          />
          <Select ctx={ctx} name="topic" label="Topic" defaultValue={v("topic", prefill ? "commercial" : "")} options={TOPIC_OPTIONS} />
          <DateField ctx={ctx} name="askedOn" label={request ? "Sent on" : "Asked on"} defaultValue={v("askedOn", today)} max={today} />
        </div>
        <TextArea
          ctx={ctx}
          name="question"
          label="Question"
          defaultValue={v("question", prefill?.question ?? "")}
          maxLength={MAX_QUESTION_CHARS}
          hint={
            request
              ? "It goes to this bidder only. Checked before saving: it may use this bidder's own figures and the tender's, never another bidder's figures, name or wording."
              : "The bidder's question as received. Its answer goes to every bidder at the same time."
          }
        />
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || blocker !== null} className="btn btn-primary">
          {pending ? "Saving…" : request ? "Log the request" : "Add the question"}
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}

/** The answer to a bidder question, or the bidder's reply to a request. */
export function ClarificationAnswerForm({
  kind,
  legal,
  action,
  askedOn,
  today,
  blocker,
  bidders,
  label,
}: {
  kind: ClarificationKind;
  legal: boolean;
  action: Action;
  askedOn: string;
  today: string;
  blocker: string | null;
  /** Bidders in the tender now: an answer to a bidder question is recorded as sent to all of them. */
  bidders: number;
  /** Names the entry, for the form's accessible name ("C-01"). */
  label: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const ctx: Ctx = { base: useId(), errors: state.status === "error" ? (state.errors ?? {}) : {} };
  const v = (name: string, fallback: string) => state.values?.[name] ?? fallback;
  const reply = kind === "request_to_bidder";
  return (
    <form action={formAction} className="space-y-3" aria-label={`${reply ? "Record the reply" : "Answer"}: ${label}`} noValidate>
      <Blocked reason={blocker} />
      {legal && (
        <p className="rounded-control bg-subtle px-3 py-2 text-sm">
          The app states no law. This answer is Legal&apos;s own, written and checked by the Legal role.
        </p>
      )}
      <fieldset disabled={blocker !== null} className="space-y-3">
        <legend className="sr-only">{reply ? "The bidder's reply" : "The answer"}</legend>
        <TextArea
          ctx={ctx}
          name="answer"
          label={reply ? "Reply received" : "Answer"}
          defaultValue={v("answer", "")}
          maxLength={MAX_ANSWER_CHARS}
          hint={
            reply
              ? "The bidder's reply as received. A figure in it is not applied here: log it as a revised figure afterwards, with its source."
              : `Checked before saving: no bidder's figures, names or wording. Saving records it as sent to all ${bidders} bidders on the answer date.`
          }
        />
        <DateField ctx={ctx} name="answeredOn" label={reply ? "Received on" : "Answered on"} defaultValue={v("answeredOn", today)} min={askedOn} max={today} />
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || blocker !== null} className="btn btn-primary">
          {pending ? "Saving…" : reply ? "Record the reply" : `Send to all ${bidders} bidders`}
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}
