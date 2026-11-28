"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

// The Scoring tab's controls for blind scoring and the score lock (DS3, D53/D54). The server checks the role; these
// forms are disabled for everyone else, with the reason beside them.

// Keyboard focus: a busy control stays focusable (aria-disabled, not disabled, which would throw focus away), and when
// a lock or unlock gives way to the other control, focus goes to the control that replaces it.
let focusOnMount: string | null = null;

function useFocusOnMount<T extends HTMLElement>(id: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (focusOnMount !== id) return;
    focusOnMount = null;
    ref.current?.focus();
  }, [id]);
  return ref;
}

/** A failed or unchanged save leaves the control in place: nothing should take focus later. */
function useClearFocusHandoff(state: FormState) {
  useEffect(() => {
    if (state.status === "error" || state.status === "unchanged") focusOnMount = null;
  }, [state]);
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
  id,
  focusAfter,
}: {
  action: (prev: FormState) => Promise<FormState>;
  label: string;
  enabled: boolean;
  auditHref: string;
  variant?: "btn-primary" | "btn-secondary";
  /** The button's id, so a control that replaces it can hand focus back. */
  id?: string;
  /** The id of the control that replaces this one once the action succeeds: it takes focus. */
  focusAfter?: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const ref = useFocusOnMount<HTMLButtonElement>(id ?? "");
  useClearFocusHandoff(state);
  return (
    <form action={formAction} className="space-y-1" aria-busy={pending || undefined}>
      <button
        ref={ref}
        id={id}
        type="submit"
        className={`btn ${variant}`}
        disabled={!enabled}
        aria-disabled={pending || undefined}
        onClick={(e) => {
          if (pending) e.preventDefault();
          else if (focusAfter) focusOnMount = focusAfter;
        }}
      >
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
  const reasonRef = useFocusOnMount<HTMLTextAreaElement>("unlock-reason");
  useClearFocusHandoff(state);
  return (
    <form action={formAction} className="space-y-2" aria-label="Unlock quality scores" aria-busy={pending || undefined} noValidate>
      <fieldset disabled={!enabled} className="space-y-2">
        <div className="space-y-1">
          <label htmlFor="unlock-reason" className="block text-xs font-medium text-ink">
            Reason for unlocking (required, kept in the audit log)
          </label>
          <textarea
            ref={reasonRef}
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
        <button
          type="submit"
          className="btn btn-secondary"
          aria-disabled={pending || undefined}
          onClick={(e) => {
            if (pending) e.preventDefault();
            else focusOnMount = "lock-scores";
          }}
        >
          {pending ? "Saving…" : "Unlock scores"}
        </button>
      </fieldset>
      <Status state={state} auditHref={auditHref} />
    </form>
  );
}
