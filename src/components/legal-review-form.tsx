"use client";

import { useActionState, useId } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const button =
  "rounded-md px-2.5 py-1 text-xs font-medium ring-1 ring-inset disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2";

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
        className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
      />
      <div className="flex flex-wrap gap-1.5">
        <button type="submit" name="status" value="needs_legal_review" disabled={pending} className={`${button} bg-white text-red-800 ring-red-300 hover:bg-red-50`}>
          Needs Legal review
        </button>
        <button
          type="submit"
          name="status"
          value="reviewed_by_legal"
          disabled={pending || !canMarkReviewed}
          aria-describedby={canMarkReviewed ? undefined : `${id}-why`}
          className={`${button} bg-white text-emerald-800 ring-emerald-300 hover:bg-emerald-50`}
        >
          Reviewed by Legal
        </button>
      </div>
      {!canMarkReviewed && (
        <p id={`${id}-why`} className={explainVisibly ? "text-xs text-slate-500" : "sr-only"}>
          Only the Legal role can mark this reviewed (demo role switcher, not access control).
        </p>
      )}
      <p role="status" aria-live="polite" className="text-xs">
        {state.status === "error" && <span className="text-red-700">{state.errors?.note ?? state.message}</span>}
        {state.status === "saved" && <span className="text-slate-600">{state.message}</span>}
      </p>
    </form>
  );
}
