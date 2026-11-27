"use client";

import { useActionState, useId } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const input = "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm aria-[invalid=true]:border-red-600";
const button =
  "rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2";

function ScoreChoice({ name, legend, defaultValue, error, id }: { name: string; legend: string; defaultValue: string; error?: string; id: string }) {
  return (
    <fieldset className="space-y-1" aria-describedby={error ? `${id}-score-error` : undefined}>
      <legend className="text-xs font-medium text-slate-700">{legend}</legend>
      <div className="flex gap-1">
        {["1", "2", "3", "4", "5"].map((v) => (
          <label key={v} className="relative flex cursor-pointer items-center">
            <input type="radio" name={name} value={v} defaultChecked={defaultValue === v} className="peer sr-only" />
            <span className="rounded-md px-2.5 py-1 text-sm ring-1 ring-slate-300 peer-checked:bg-slate-900 peer-checked:text-white peer-checked:ring-slate-900 peer-focus-visible:outline-2 peer-focus-visible:outline-slate-900">
              {v}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p id={`${id}-score-error`} className="text-xs text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function Comment({ id, defaultValue, error, label }: { id: string; defaultValue: string; error?: string; label: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={`${id}-comment`} className="block text-xs font-medium text-slate-700">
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
        <p id={`${id}-comment-error`} className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

function Status({ state }: { state: FormState }) {
  return (
    <p role="status" aria-live="polite" className="text-xs">
      {state.status === "error" && state.message && <span className="text-red-700">{state.message}</span>}
      {(state.status === "saved" || state.status === "unchanged") && <span className="text-slate-600">{state.message}</span>}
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
      <button type="submit" disabled={pending} className={`${button} bg-slate-900 text-white hover:bg-slate-700`}>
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
        <button type="submit" name="mode" value="accept" disabled={pending} className={`${button} bg-slate-900 text-white hover:bg-slate-700`}>
          Accept {suggestedScore}
        </button>
        <span className="text-xs text-slate-500">or</span>
        <ScoreChoice id={id} name="score" legend="Your own score" defaultValue={state.values?.score ?? ""} error={state.errors?.score} />
        <button type="submit" name="mode" value="change" disabled={pending} className={`${button} bg-white text-slate-900 ring-1 ring-slate-300 hover:bg-slate-50`}>
          Change to my score
        </button>
      </div>
      <Status state={state} />
    </form>
  );
}
