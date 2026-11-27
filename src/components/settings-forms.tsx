"use client";

import Link from "next/link";
import { useActionState } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const inputClass = "field tabular-nums";
const buttonClass = "btn btn-primary";

function Field({
  id,
  name,
  label,
  defaultValue,
  error,
  type = "text",
  inputMode,
}: {
  id: string;
  name: string;
  label: string;
  defaultValue: string;
  error?: string;
  type?: string;
  inputMode?: "decimal";
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        inputMode={inputMode}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={inputClass}
      />
      {error && (
        <p id={`${id}-error`} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function Status({ state, auditHref }: { state: FormState; auditHref: string }) {
  return (
    <p role="status" aria-live="polite" className="min-h-4 text-xs text-muted">
      {state.status === "saved" && (
        <>
          {state.message}{" "}
          <Link href={auditHref} className="underline">
            See the audit log
          </Link>
        </>
      )}
      {state.status === "unchanged" && state.message}
      {state.status === "error" && state.message && <span className="text-danger">{state.message}</span>}
    </p>
  );
}

export function CoordinationCostForm({ action, value, auditHref }: { action: Action; value: string; auditHref: string }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="space-y-2">
      <Field
        id="coordination-cost"
        name="coordinationCost"
        label="Coordination cost per additional agency (EUR)"
        defaultValue={state.values?.coordinationCost ?? value}
        error={state.errors?.coordinationCost}
        inputMode="decimal"
      />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving…" : "Save coordination cost"}
      </button>
      <Status state={state} auditHref={auditHref} />
    </form>
  );
}

export function ScenarioPctForm({
  action,
  low,
  high,
  auditHref,
}: {
  action: Action;
  low: string;
  high: string;
  auditHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <Field id="scenario-low" name="low" label="Low scenario (%)" defaultValue={state.values?.low ?? low} error={state.errors?.low} inputMode="decimal" />
        <Field id="scenario-high" name="high" label="High scenario (%)" defaultValue={state.values?.high ?? high} error={state.errors?.high} inputMode="decimal" />
      </div>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving…" : "Save scenario range"}
      </button>
      <Status state={state} auditHref={auditHref} />
    </form>
  );
}

export function FxRateForm({
  action,
  currency,
  rate,
  date,
  source,
  auditHref,
}: {
  action: Action;
  currency: string;
  rate: string;
  date: string;
  source: string;
  auditHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const id = `fx-${currency}`;
  return (
    <form action={formAction} className="grid gap-2 sm:grid-cols-[8rem_10rem_minmax(0,1fr)] sm:items-start xl:grid-cols-[8rem_10rem_minmax(0,1fr)_auto]">
      <Field id={`${id}-rate`} name="rate" label={`${currency} per 1 EUR`} defaultValue={state.values?.rate ?? rate} error={state.errors?.rate} inputMode="decimal" />
      <Field id={`${id}-date`} name="date" label="Rate date" type="date" defaultValue={state.values?.date ?? date} error={state.errors?.date} />
      <Field id={`${id}-source`} name="source" label="Source" defaultValue={state.values?.source ?? source} error={state.errors?.source} />
      <div className="space-y-1 sm:col-span-3 xl:col-span-1 xl:pt-5">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Saving…" : `Save ${currency} rate`}
        </button>
        <Status state={state} auditHref={auditHref} />
      </div>
    </form>
  );
}

export function NearTieToleranceForm({ action, value, auditHref }: { action: Action; value: string; auditHref: string }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="space-y-2">
      <Field
        id="near-tie-tolerance"
        name="tolerance"
        label="Near-tie tolerance (%)"
        defaultValue={state.values?.tolerance ?? value}
        error={state.errors?.tolerance}
        inputMode="decimal"
      />
      <p className="text-xs text-muted">
        Below this difference, two options are shown as effectively equal. The difference is a % of the cheapest single network for award
        options, and of the cheapest offer in a country for per-country gaps.
      </p>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving…" : "Save tolerance"}
      </button>
      <Status state={state} auditHref={auditHref} />
    </form>
  );
}

export function ScoreToleranceForm({ action, value, auditHref }: { action: Action; value: string; auditHref: string }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="space-y-2">
      <Field
        id="score-tolerance"
        name="tolerance"
        label="Score tolerance (points)"
        defaultValue={state.values?.tolerance ?? value}
        error={state.errors?.tolerance}
        inputMode="decimal"
      />
      <p className="text-xs text-muted">Below this difference, options are shown as effectively equal on score.</p>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Saving…" : "Save score tolerance"}
      </button>
      <Status state={state} auditHref={auditHref} />
    </form>
  );
}

export function CpmOverrideForm({
  action,
  label,
  value,
  overridden,
  auditHref,
}: {
  action: Action;
  label: string;
  value: string;
  overridden: boolean;
  auditHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const id = `cpm-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <form action={formAction} className="mt-1 space-y-1 text-left">
      <Field id={id} name="cpm" label={label} defaultValue={state.values?.cpm ?? value} error={state.errors?.cpm} inputMode="decimal" />
      <div className="flex gap-2">
        <button type="submit" name="intent" value="set" disabled={pending} className={buttonClass}>
          Override
        </button>
        {overridden && (
          <button
            type="submit"
            name="intent"
            value="clear"
            disabled={pending}
            className="btn btn-secondary"
          >
            Use benchmark median
          </button>
        )}
      </div>
      <Status state={state} auditHref={auditHref} />
    </form>
  );
}
