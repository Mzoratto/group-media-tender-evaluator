"use client";

import { useActionState, useId, useState } from "react";
import type { FieldFormKind } from "@/domain/field-input";
import { REVISION_SOURCE_KINDS, SOURCE_KIND_LABELS } from "@/domain/negotiation";
import { IDLE, type FormState } from "@/lib/form-state";
import { describedBy, FieldError, fieldId, type Ctx } from "./form-fields";
import { ValueInputs } from "./review-forms";

// Forms of the Negotiation page (slice 12). The server validates everything again (src/domain/negotiation.ts) and,
// for a round request, checks it for anything of another bidder's before saving (D62).

type Action<S extends FormState = FormState> = (prev: S, formData: FormData) => Promise<S>;

/** A round request the server refused: the parts that belong to another bidder, one sentence each. */
export type OpenRoundState = FormState & { blocked?: string[] };

function Status({ state }: { state: FormState }) {
  return (
    <p role="status" aria-live="polite" className="text-xs">
      {state.status === "error" && state.message && <span className="font-bold text-danger">{state.message}</span>}
      {(state.status === "saved" || state.status === "unchanged") && <span className="font-bold text-ok-fg">{state.message}</span>}
    </p>
  );
}

function DateField({ ctx, name, label, defaultValue, max }: { ctx: Ctx; name: string; label: string; defaultValue: string; max: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={fieldId(ctx, name)} className="label-caps block text-muted">
        {label}
      </label>
      <input
        id={fieldId(ctx, name)}
        type="date"
        name={name}
        max={max}
        defaultValue={defaultValue}
        aria-invalid={ctx.errors[name] ? true : undefined}
        aria-describedby={describedBy(ctx, name)}
        className="field"
      />
      <FieldError ctx={ctx} name={name} />
    </div>
  );
}

export function OpenRoundForm({
  action,
  agencyName,
  nextRound,
  today,
  disabledReason,
}: {
  action: Action<OpenRoundState>;
  agencyName: string;
  nextRound: number;
  today: string;
  /** Set for roles other than procurement: the form shows, disabled, with the reason. */
  disabledReason: string | null;
}) {
  const base = useId();
  const [state, formAction, pending] = useActionState(action, IDLE as OpenRoundState);
  const ctx: Ctx = { base, errors: state.status === "error" ? (state.errors ?? {}) : {} };
  const blocked = state.status === "error" ? (state.blocked ?? []) : [];
  const blockedId = `${base}-blocked`;
  const textId = fieldId(ctx, "requestText");
  return (
    <form action={formAction} className="space-y-3" aria-label={`Open round ${nextRound} with ${agencyName}`} noValidate>
      {disabledReason && <p className="rounded-control bg-ask-bg px-3 py-2 text-sm text-ask-fg">{disabledReason}</p>}
      <fieldset disabled={disabledReason !== null || pending} className="space-y-3">
        <legend className="sr-only">Round {nextRound} request</legend>
        <div className="space-y-1">
          <label htmlFor={textId} className="label-caps block text-muted">
            What you asked {agencyName}
          </label>
          <textarea
            id={textId}
            name="requestText"
            rows={4}
            defaultValue={state.values?.requestText ?? ""}
            aria-invalid={ctx.errors.requestText || blocked.length > 0 ? true : undefined}
            aria-describedby={[describedBy(ctx, "requestText"), blocked.length > 0 ? blockedId : null].filter(Boolean).join(" ") || undefined}
            className="field"
          />
          <p className="text-xs text-muted">This text goes to {agencyName} only. It may not contain another bidder&apos;s figures, name or wording.</p>
          <FieldError ctx={ctx} name="requestText" />
          {blocked.length > 0 && (
            <div id={blockedId} role="alert" className="space-y-1 rounded-control bg-warn-bg p-3 text-sm text-warn-fg">
              <p className="font-bold">Not saved. Remove these parts first:</p>
              <ul className="list-disc space-y-0.5 pl-5">
                {blocked.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <DateField ctx={ctx} name="requestedOn" label="Requested on" defaultValue={state.values?.requestedOn ?? today} max={today} />
        <button type="submit" className="btn btn-primary">
          {pending ? "Saving…" : `Open round ${nextRound}`}
        </button>
      </fieldset>
      {blocked.length === 0 && <Status state={state} />}
    </form>
  );
}

export function ReplyForm({ action, roundNo, requestedOn, today }: { action: Action; roundNo: number; requestedOn: string; today: string }) {
  const base = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  const ctx: Ctx = { base, errors: state.status === "error" ? (state.errors ?? {}) : {} };
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2" aria-label={`Record the reply to round ${roundNo}`} noValidate>
      <DateField ctx={ctx} name="receivedOn" label="Reply received on" defaultValue={state.values?.receivedOn ?? today} max={today} />
      <input type="hidden" name="requestedOn" value={requestedOn} />
      <button type="submit" className="btn btn-secondary" disabled={pending}>
        {pending ? "Saving…" : "Record reply"}
      </button>
      <div className="basis-full">
        <Status state={state} />
      </div>
    </form>
  );
}

export type FieldChoice = { id: string; label: string; kind: FieldFormKind; currency: string; defaults: Record<string, string>; current: string };
export type OriginChoice = { value: string; label: string };

export function LogRevisionForm({
  action,
  agencyName,
  fields,
  origins,
  initialFieldId,
}: {
  action: Action;
  agencyName: string;
  fields: FieldChoice[];
  /** Rounds with a reply, or the one clarification the page was opened for. */
  origins: OriginChoice[];
  initialFieldId: string | null;
}) {
  const base = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  const [fieldIdValue, setFieldId] = useState(state.values?.fieldId ?? initialFieldId ?? fields[0]?.id ?? "");
  const errors = state.status === "error" ? (state.errors ?? {}) : {};
  const ctx: Ctx = { base, errors };
  const field = fields.find((f) => f.id === fieldIdValue) ?? fields[0];
  const values = state.status === "error" && state.values?.fieldId === field?.id ? state.values : (field?.defaults ?? {});
  if (!field) return <p className="text-sm text-muted">This offer has no fields.</p>;
  return (
    <form action={formAction} className="space-y-3" aria-label={`Log a revised figure for ${agencyName}`} noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor={fieldId(ctx, "fieldId")} className="label-caps block text-muted">
            Field
          </label>
          <select id={fieldId(ctx, "fieldId")} name="fieldId" value={field.id} onChange={(e) => setFieldId(e.target.value)} className="field">
            {fields.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted">Now: {field.current}</p>
        </div>
        <div className="space-y-1">
          <label htmlFor={fieldId(ctx, "origin")} className="label-caps block text-muted">
            From
          </label>
          <select id={fieldId(ctx, "origin")} name="origin" defaultValue={state.values?.origin ?? origins[0]?.value} className="field">
            {origins.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="rounded-control border border-line p-3">
        <p className="label-caps mb-2 text-muted">Revised value</p>
        <ValueInputs key={field.id} kind={field.kind} values={values} errors={errors} currency={field.currency} />
        {errors.value && <p className="text-xs text-danger">{errors.value}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
        <fieldset className="space-y-1">
          <legend className="label-caps text-muted">Source</legend>
          <div className="flex gap-4 text-sm">
            {REVISION_SOURCE_KINDS.map((k) => (
              <label key={k} className="flex items-center gap-1.5">
                <input type="radio" name="sourceKind" value={k} defaultChecked={(state.values?.sourceKind ?? "document") === k} />
                {SOURCE_KIND_LABELS[k]}
              </label>
            ))}
          </div>
          <FieldError ctx={ctx} name="sourceKind" />
        </fieldset>
        <div className="space-y-1">
          <label htmlFor={fieldId(ctx, "sourceLabel")} className="label-caps block text-muted">
            Document and page, or what the note records
          </label>
          <input
            id={fieldId(ctx, "sourceLabel")}
            name="sourceLabel"
            defaultValue={state.values?.sourceLabel ?? ""}
            placeholder="Revised offer, round 1, p. 2"
            aria-invalid={errors.sourceLabel ? true : undefined}
            aria-describedby={describedBy(ctx, "sourceLabel")}
            className="field"
          />
          <FieldError ctx={ctx} name="sourceLabel" />
        </div>
      </div>
      <p className="text-xs text-muted">A revised figure changes no total until a person confirms it.</p>
      <button type="submit" className="btn btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Log revised figure"}
      </button>
      <Status state={state} />
    </form>
  );
}

/**
 * Confirm or reject (with a note) a revised figure. `blockedReason`: set when the acting role may not confirm it
 * (a figure that feeds the cost model, and not the procurement role; after PR #20); rejecting stays open.
 */
export function RevisionDecision({
  confirm,
  reject,
  label,
  blockedReason = null,
  commentHref,
}: {
  confirm: Action;
  reject: Action;
  label: string;
  blockedReason?: string | null;
  commentHref?: string;
}) {
  const base = useId();
  const [confirmState, confirmAction, confirming] = useActionState(confirm, IDLE);
  const [rejectState, rejectAction, rejecting] = useActionState(reject, IDLE);
  const ctx: Ctx = { base, errors: rejectState.status === "error" ? (rejectState.errors ?? {}) : {} };
  return (
    <div className="flex flex-wrap items-start gap-3">
      <form action={confirmAction} aria-label={`Confirm ${label}`} className="max-w-md space-y-1">
        <button type="submit" className="btn btn-primary" disabled={confirming || rejecting || blockedReason !== null} aria-describedby={blockedReason ? `${base}-blocked` : undefined}>
          {confirming ? "Confirming…" : "Confirm"}
        </button>
        {blockedReason && (
          <p id={`${base}-blocked`} className="text-xs text-muted">
            {blockedReason}{" "}
            {commentHref && (
              <a href={commentHref} className="underline">
                Comment for procurement
              </a>
            )}
          </p>
        )}
        <Status state={confirmState} />
      </form>
      <form action={rejectAction} aria-label={`Reject ${label}`} className="flex flex-wrap items-start gap-2" noValidate>
        <div className="space-y-1">
          <label htmlFor={fieldId(ctx, "note")} className="sr-only">
            Why is {label} rejected?
          </label>
          <input
            id={fieldId(ctx, "note")}
            name="note"
            placeholder="Why reject (required)"
            defaultValue={rejectState.values?.note ?? ""}
            aria-invalid={ctx.errors.note ? true : undefined}
            aria-describedby={describedBy(ctx, "note")}
            className="field"
          />
          <FieldError ctx={ctx} name="note" />
        </div>
        <button type="submit" className="btn btn-secondary" disabled={confirming || rejecting}>
          {rejecting ? "Rejecting…" : "Reject"}
        </button>
        {!ctx.errors.note && <Status state={rejectState} />}
      </form>
    </div>
  );
}
