"use client";

import Link from "next/link";
import { useActionState, useId } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/**
 * Confirm or dismiss an LLM flag suggestion, always with a reason (D29). A disagreement cannot be confirmed: the
 * button is disabled and says why, with a link to the field to correct when one is given.
 */
export function FlagDecisionForm({
  action,
  label,
  canConfirm,
  fieldHref,
}: {
  action: Action;
  /** What the decision is about, for the form's accessible name. */
  label: string;
  canConfirm: boolean;
  /** Where to correct the field a disagreement contradicts; null where the page already links to it. */
  fieldHref: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const id = useId();
  const error = state.status === "error" ? (state.errors?.reason ?? state.message) : undefined;
  return (
    <form action={formAction} className="space-y-1.5" aria-label={`Decide on the suggestion: ${label}`}>
      <label htmlFor={`${id}-reason`} className="block text-xs font-bold">
        Reason (required)
      </label>
      <textarea
        id={`${id}-reason`}
        name="reason"
        required
        rows={2}
        defaultValue={state.values?.reason ?? ""}
        aria-invalid={state.errors?.reason ? true : undefined}
        aria-describedby={error ? `${id}-msg` : undefined}
        className="field"
      />
      <div className="flex flex-wrap gap-1.5">
        <button
          type="submit"
          name="decision"
          value="confirmed"
          disabled={pending || !canConfirm}
          aria-describedby={canConfirm ? undefined : `${id}-why`}
          className="btn btn-secondary"
        >
          Confirm
        </button>
        <button type="submit" name="decision" value="dismissed" disabled={pending} className="btn btn-secondary">
          Dismiss
        </button>
      </div>
      {!canConfirm && (
        <p id={`${id}-why`} className="text-xs text-muted">
          Correct the field first, or dismiss.{" "}
          {fieldHref && (
            <Link href={fieldHref} className="font-bold underline">
              Open the field
            </Link>
          )}
        </p>
      )}
      <p id={`${id}-msg`} role="status" aria-live="polite" className="text-xs">
        {error && <span className="text-danger">{error}</span>}
        {(state.status === "saved" || state.status === "unchanged") && <span className="text-muted">{state.message}</span>}
      </p>
    </form>
  );
}
