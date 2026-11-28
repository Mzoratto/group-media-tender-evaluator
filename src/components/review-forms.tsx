"use client";

import { useActionState, useId } from "react";
import {
  OWNERSHIP_CHOICES,
  PRICING_MODEL_CHOICES,
  REBATE_POLICY_CHOICES,
  TIER_MODE_CHOICES,
  type FieldFormKind,
} from "@/domain/field-input";
import { PRICING_MODEL_LABELS } from "@/domain/labels";
import { IDLE, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const inputClass = "field";
const primary = "btn btn-primary";
// "Confirm as extracted" is the one main action on the review screen.
const accent = "btn btn-accent";

const REBATE_LABELS: Record<string, string> = {
  passed_back: "Passed back to the client",
  retained: "Retained by the agency",
  undisclosed: "Undisclosed",
  none: "No volume rebates received",
};
const TIER_MODE_LABELS: Record<string, string> = {
  marginal: "Marginal: each rate applies to the volume in its band",
  whole_volume: "Whole volume: the band reached sets the rate for all volume",
  not_stated: "Not stated",
};

function ErrorText({ id, error }: { id: string; error?: string }) {
  return error ? (
    <p id={id} className="text-xs text-danger">
      {error}
    </p>
  ) : null;
}

export function ConfirmForm({
  action,
  label,
  blockedReason,
}: {
  action: (prev: FormState) => Promise<FormState>;
  label: string;
  blockedReason: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="space-y-1">
      <button type="submit" className={accent} disabled={pending || blockedReason !== null} aria-describedby={blockedReason ? "confirm-blocked" : undefined}>
        {pending ? "Confirming…" : label}
      </button>
      {blockedReason && (
        <p id="confirm-blocked" className="text-xs text-muted">
          {blockedReason}
        </p>
      )}
      <p role="status" aria-live="polite" className="text-xs text-danger">
        {state.status === "error" ? state.message : ""}
      </p>
    </form>
  );
}

/** Kind-specific inputs, prefilled from the current value (or what the user typed before an error). Also used for revised figures (slice 12). */
export function ValueInputs({ kind, values, errors, currency }: { kind: FieldFormKind; values: Record<string, string>; errors: Record<string, string>; currency: string }) {
  const uid = useId();
  const text = (name: string, label: string, props: { inputMode?: "decimal" | "numeric"; hint?: string } = {}) => (
    <div className="space-y-1">
      <label htmlFor={`${uid}-${name}`} className="block text-xs font-medium text-ink">
        {label}
      </label>
      <input
        id={`${uid}-${name}`}
        name={name}
        inputMode={props.inputMode}
        defaultValue={values[name] ?? ""}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `${uid}-${name}-error` : undefined}
        className={inputClass}
      />
      {props.hint && <p className="text-xs text-muted">{props.hint}</p>}
      <ErrorText id={`${uid}-${name}-error`} error={errors[name]} />
    </div>
  );
  const select = (name: string, label: string, options: readonly string[], labels: Record<string, string> = {}) => (
    <div className="space-y-1">
      <label htmlFor={`${uid}-${name}`} className="block text-xs font-medium text-ink">
        {label}
      </label>
      <select id={`${uid}-${name}`} name={name} defaultValue={values[name] ?? options[0]} className={inputClass}>
        {options.map((o) => (
          <option key={o} value={o}>
            {labels[o] ?? o}
          </option>
        ))}
      </select>
    </div>
  );
  const area = (name: string, label: string, hint: string) => (
    <div className="space-y-1">
      <label htmlFor={`${uid}-${name}`} className="block text-xs font-medium text-ink">
        {label}
      </label>
      <textarea
        id={`${uid}-${name}`}
        name={name}
        rows={4}
        defaultValue={values[name] ?? ""}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={`${uid}-${name}-hint${errors[name] ? ` ${uid}-${name}-error` : ""}`}
        className={inputClass}
      />
      <p id={`${uid}-${name}-hint`} className="text-xs text-muted">
        {hint}
      </p>
      <ErrorText id={`${uid}-${name}-error`} error={errors[name]} />
    </div>
  );
  const yesNo = (name: string, legend: string) => (
    <fieldset className="space-y-1">
      <legend className="text-xs font-medium text-ink">{legend}</legend>
      <div className="flex gap-4 text-sm">
        {["yes", "no"].map((v) => (
          <label key={v} className="flex items-center gap-1.5">
            <input type="radio" name={name} value={v} defaultChecked={values[name] === v} />
            {v === "yes" ? "Yes" : "No"}
          </label>
        ))}
      </div>
      <ErrorText id={`${uid}-${name}-error`} error={errors[name]} />
    </fieldset>
  );

  switch (kind) {
    case "amount":
      return text("amount", `Amount (${currency})`, { inputMode: "decimal" });
    case "fee":
      return (
        <div className="space-y-3">
          {text("amount", `Fee (${currency})`, { inputMode: "decimal" })}
          {area("tiers", "Volume tiers", 'Optional. One tier per line: "480000 up to 20000000" (fee up to that media cost), last line "640000 above". Leave empty for a flat fee.')}
        </div>
      );
    case "days":
      return text("days", "Payment terms (days)", { inputMode: "numeric" });
    case "yes_no":
      return yesNo("answer", "Does the offer grant this?");
    case "pricing_model":
      return select("choice", "Pricing model", PRICING_MODEL_CHOICES, PRICING_MODEL_LABELS);
    case "termination":
      return (
        <div className="space-y-3">
          {text("noticeDays", "Notice period (days)", { inputMode: "numeric", hint: "Leave empty if the offer does not state it." })}
          {yesNo("autoRenewal", "Renews automatically?")}
          {text("autoRenewalTermMonths", "Renewal period (months)", { inputMode: "numeric" })}
        </div>
      );
    case "ip":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          {select("creative", "Creative work belongs to", OWNERSHIP_CHOICES)}
          {select("data", "Campaign data belongs to", OWNERSHIP_CHOICES)}
        </div>
      );
    case "rebate":
      return (
        <div className="space-y-3">
          {select("policy", "Rebate policy", REBATE_POLICY_CHOICES, REBATE_LABELS)}
          {text("passBackPct", "Passed back (% of media cost)", { inputMode: "decimal", hint: "Only for rebates passed back; empty if not quantified." })}
        </div>
      );
    case "commission":
      return (
        <div className="space-y-3">
          {select("mode", "How bands apply", TIER_MODE_CHOICES, TIER_MODE_LABELS)}
          {area("bands", "Commission bands", 'One band per line, e.g. "4.5% up to 25000000", last line "3% above".')}
        </div>
      );
    case "rate_card":
      return area("lines", "Day rates", 'One role per line, e.g. "Media planner: 650 EUR".');
    case "lines":
      return area("lines", "Items", "One item per line.");
  }
}

export function CorrectionForm({
  action,
  kind,
  defaults,
  currency,
}: {
  action: Action;
  kind: FieldFormKind;
  defaults: Record<string, string>;
  currency: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const uid = useId();
  const values = state.values ?? defaults;
  const errors = state.errors ?? {};
  return (
    <form action={formAction} className="space-y-3">
      <ValueInputs kind={kind} values={values} errors={errors} currency={currency} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="notStated" defaultChecked={values.notStated === "on"} />
        Not stated in the offer
      </label>
      <div className="space-y-1">
        <label htmlFor={`${uid}-reason`} className="block text-xs font-medium text-ink">
          Reason for the correction (required)
        </label>
        <textarea
          id={`${uid}-reason`}
          name="reason"
          rows={2}
          defaultValue={state.values?.reason ?? ""}
          aria-invalid={errors.reason ? true : undefined}
          aria-describedby={errors.reason ? `${uid}-reason-error` : undefined}
          className={inputClass}
        />
        <ErrorText id={`${uid}-reason-error`} error={errors.reason} />
      </div>
      <ErrorText id={`${uid}-value-error`} error={errors.value} />
      <p role="status" aria-live="polite" className="text-xs text-danger">
        {state.status === "error" && state.message ? state.message : ""}
      </p>
      <button type="submit" className={primary} disabled={pending}>
        {pending ? "Saving…" : "Save correction"}
      </button>
    </form>
  );
}

/** A comment for procurement on a field (any role, after PR #20). */
export function CommentForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const uid = useId();
  const error = state.errors?.comment;
  return (
    <form action={formAction} className="space-y-2" aria-label="Comment for procurement">
      <label htmlFor={`${uid}-comment`} className="block text-xs font-medium text-ink">
        Comment for procurement
      </label>
      <textarea
        id={`${uid}-comment`}
        name="comment"
        rows={2}
        maxLength={1000}
        defaultValue={state.status === "error" ? (state.values?.comment ?? "") : ""}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${uid}-comment-error` : undefined}
        className={inputClass}
      />
      <ErrorText id={`${uid}-comment-error`} error={error} />
      <p role="status" aria-live="polite" className="text-xs text-ok-fg">
        {state.status === "saved" ? state.message : ""}
      </p>
      <button type="submit" className="btn btn-secondary" disabled={pending}>
        {pending ? "Saving…" : "Add comment"}
      </button>
    </form>
  );
}
