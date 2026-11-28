"use client";

import { useActionState, useId } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

// The draft brief (slice 08, D9): generate it from the fixed template, edit it as markdown, save, print.

type Action = (prev: FormState, data: FormData) => Promise<FormState>;

function Status({ state }: { state: FormState }) {
  if (state.status === "saved" || state.status === "unchanged") {
    return (
      <p role="status" className="text-sm font-bold text-ok-fg">
        {state.message}
      </p>
    );
  }
  if (state.status === "error" && state.message) {
    return (
      <p role="alert" className="text-sm font-bold text-danger">
        {state.message}
      </p>
    );
  }
  return null;
}

/** `edited`: the buyer changed the saved draft, so generating again must be confirmed. */
export function GenerateBriefForm({ action, hasDraft, edited }: { action: Action; hasDraft: boolean; edited: boolean }) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  const error = state.status === "error" ? state.errors?.overwrite : undefined;
  return (
    <form action={formAction} className="space-y-2" aria-label="Generate the draft brief">
      {edited && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="overwrite" value="yes" aria-describedby={error ? `${id}-err` : undefined} />
          Replace my edits with a new draft
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={hasDraft ? "btn btn-secondary" : "btn btn-primary"}>
          {pending ? "Generating…" : hasDraft ? "Generate again" : "Generate draft"}
        </button>
        <Status state={state} />
      </div>
      {error && (
        <p id={`${id}-err`} role="alert" className="text-sm font-bold text-danger">
          {error}
        </p>
      )}
    </form>
  );
}

export function BriefEditor({ action, markdown }: { action: Action; markdown: string }) {
  const id = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  const error = state.status === "error" ? state.errors?.markdown : undefined;
  return (
    <form action={formAction} className="space-y-3 print:hidden" aria-label="Edit the draft brief">
      <label htmlFor={`${id}-md`} className="label-caps block text-muted">
        Draft brief (markdown)
      </label>
      <textarea
        id={`${id}-md`}
        name="markdown"
        defaultValue={state.values?.markdown ?? markdown}
        rows={28}
        spellCheck
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        className="field font-mono text-xs leading-relaxed"
      />
      {error && (
        <p id={`${id}-err`} className="text-sm font-bold text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Saving…" : "Save draft"}
        </button>
        <button type="button" onClick={() => window.print()} className="btn btn-secondary">
          Print
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}
