"use client";

import { useActionState, useId } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const input = "field";
const button = "btn focus-visible:outline-2 focus-visible:outline-offset-2";

function ScoreChoice({ name, legend, defaultValue, error, id }: { name: string; legend: string; defaultValue: string; error?: string; id: string }) {
  return (
    <fieldset className="space-y-1" aria-describedby={error ? `${id}-score-error` : undefined}>
      <legend className="label-caps text-muted">{legend}</legend>
      <div className="flex gap-1">
        {["1", "2", "3", "4", "5"].map((v) => (
          <label key={v} className="relative flex cursor-pointer items-center">
            <input type="radio" name={name} value={v} defaultChecked={defaultValue === v} className="peer sr-only" />
            <span className="rounded-control border border-input-line px-2.5 py-1 text-sm peer-checked:border-carbon peer-checked:bg-carbon peer-checked:text-on-carbon peer-focus-visible:outline-2 peer-focus-visible:outline-carbon">
              {v}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p id={`${id}-score-error`} className="text-xs text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function Comment({ id, defaultValue, error, label }: { id: string; defaultValue: string; error?: string; label: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={`${id}-comment`} className="label-caps block text-muted">
        {label}
      </label>
      <textarea
        id={`${id}-comment`}
        name="comment"
        rows={2}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-comment-error` : undefined}
        className={input}
      />
      {error && (
        <p id={`${id}-comment-error`} className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function Status({ state }: { state: FormState }) {
  return (
    <p role="status" aria-live="polite" className="text-xs">
      {state.status === "error" && state.message && <span className="text-danger">{state.message}</span>}
      {(state.status === "saved" || state.status === "unchanged") && <span className="text-muted">{state.message}</span>}
    </p>
  );
}

export function ScoreForm({ action, current, label }: { action: Action; current: { score: number; comment: string } | null; label: string }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const id = useId();
  const values = state.values ?? { score: current ? String(current.score) : "", comment: current?.comment ?? "" };
  return (
    <form action={formAction} className="space-y-2" aria-label={label}>
      <ScoreChoice id={id} name="score" legend="Score (1 = poor, 5 = excellent)" defaultValue={values.score ?? ""} error={state.errors?.score} />
      <Comment id={id} label="Comment (required)" defaultValue={values.comment ?? ""} error={state.errors?.comment} />
      <button type="submit" disabled={pending} className={`${button} btn-primary`}>
        {current ? "Update my score" : "Save my score"}
      </button>
      <Status state={state} />
    </form>
  );
}

export function SuggestionForm({ action, suggestedScore, label }: { action: Action; suggestedScore: number; label: string }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const id = useId();
  return (
    <form action={formAction} className="space-y-2" aria-label={label}>
      <Comment id={id} label="Your comment (required to accept or change)" defaultValue={state.values?.comment ?? ""} error={state.errors?.comment} />
      <div className="flex flex-wrap items-end gap-3">
        <button type="submit" name="mode" value="accept" disabled={pending} className={`${button} btn-primary`}>
          Accept {suggestedScore}
        </button>
        <span className="text-xs text-muted">or</span>
        <ScoreChoice id={id} name="score" legend="Your own score" defaultValue={state.values?.score ?? ""} error={state.errors?.score} />
        <button type="submit" name="mode" value="change" disabled={pending} className={`${button} btn-secondary`}>
          Change to my score
        </button>
      </div>
      <Status state={state} />
    </form>
  );
}

/** Live mode only: asks the model for a suggestion, which then appears as a pending suggestion (one LLM call). */
export function SuggestScoreForm({ action, label }: { action: Action; label: string }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="space-y-1" aria-label={label}>
      {/* The visible text is short; the accessible name says which criterion and agency (one button per cell). */}
      <button type="submit" disabled={pending} aria-label={label} className={`${button} btn-secondary`}>
        {pending ? "Asking the model…" : "Suggest score"}
      </button>
      <Status state={state} />
    </form>
  );
}
