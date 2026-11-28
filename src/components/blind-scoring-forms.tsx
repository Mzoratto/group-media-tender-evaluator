"use client";

import Link from "next/link";
import { useActionState } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

// The Scoring tab's controls for blind scoring and the score lock (DS3, D53/D54). The server checks the role; these
// forms are disabled for everyone else, with the reason beside them.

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
      {state.status === "error" && !state.errors && <span className="text-danger">{state.message}</span>}
    </p>
  );
}

/**
 * One button that runs a bound server action. The action goes to the form as it is (no client wrapper), so the button
 * works before the page has hydrated too.
 */
export function ActionButton({
  action,
  label,
  enabled,
  auditHref,
  variant = "btn-secondary",
}: {
  action: (prev: FormState) => Promise<FormState>;
  label: string;
  enabled: boolean;
  auditHref: string;
  variant?: "btn-primary" | "btn-secondary";
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="space-y-1">
      <button type="submit" className={`btn ${variant}`} disabled={!enabled || pending}>
        {pending ? "Saving…" : label}
      </button>
      <Status state={state} auditHref={auditHref} />
    </form>
  );
}

/** Unlocking needs a reason (10 to 1000 characters); the audit log keeps it. */
export function UnlockScoresForm({
  action,
  enabled,
  auditHref,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  enabled: boolean;
  auditHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const error = state.errors?.reason;
  return (
    <form action={formAction} className="space-y-2" aria-label="Unlock quality scores" noValidate>
      <fieldset disabled={!enabled || pending} className="space-y-2">
        <div className="space-y-1">
          <label htmlFor="unlock-reason" className="block text-xs font-medium text-ink">
            Reason for unlocking (required, kept in the audit log)
          </label>
          <textarea
            id="unlock-reason"
            name="reason"
            rows={2}
            defaultValue={state.values?.reason ?? ""}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "unlock-reason-error" : undefined}
            className="field"
          />
          {error && (
            <p id="unlock-reason-error" className="text-xs text-danger">
              {error}
            </p>
          )}
        </div>
        <button type="submit" className="btn btn-secondary">
          {pending ? "Saving…" : "Unlock scores"}
        </button>
      </fieldset>
      <Status state={state} auditHref={auditHref} />
    </form>
  );
}
