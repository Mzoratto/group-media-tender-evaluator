"use client";

import { useActionState, useId } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const button = "btn btn-secondary";

/** "Needs Legal review" for anyone; "Reviewed by Legal" for the Legal role only (stated, not hidden). */
export function LegalReviewForm({
  action,
  canMarkReviewed,
  label,
  explainVisibly = true,
}: {
  action: Action;
  canMarkReviewed: boolean;
  label: string;
  /** False where the page already states the Legal-role rule once; the reason stays for screen readers. */
  explainVisibly?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const id = useId();
  return (
    <form action={formAction} className="space-y-1.5" aria-label={`Legal review: ${label}`}>
      <label htmlFor={`${id}-note`} className="sr-only">
        Note for Legal on {label}
      </label>
      <input
        id={`${id}-note`}
        name="note"
        placeholder="Note (optional)"
        defaultValue={state.values?.note ?? ""}
        aria-invalid={state.errors?.note ? true : undefined}
        className="field"
      />
      <div className="flex flex-wrap gap-1.5">
        <button type="submit" name="status" value="needs_legal_review" disabled={pending} className={button}>
          Needs Legal review
        </button>
        <button
          type="submit"
          name="status"
          value="reviewed_by_legal"
          disabled={pending || !canMarkReviewed}
          aria-describedby={canMarkReviewed ? undefined : `${id}-why`}
          className={button}
        >
          Reviewed by Legal
        </button>
      </div>
      {!canMarkReviewed && (
        <p id={`${id}-why`} className={explainVisibly ? "text-xs text-muted" : "sr-only"}>
          Only the Legal role can mark this reviewed (demo role switcher, not access control).
        </p>
      )}
      <p role="status" aria-live="polite" className="text-xs">
        {state.status === "error" && <span className="text-danger">{state.errors?.note ?? state.message}</span>}
        {state.status === "saved" && <span className="text-muted">{state.message}</span>}
      </p>
    </form>
  );
}
