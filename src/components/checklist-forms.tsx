"use client";

import { useActionState, useId } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const input = "field disabled:bg-subtle";
const button = "btn focus-visible:outline-2 focus-visible:outline-offset-2";

function Status({ state }: { state: FormState }) {
  return (
    <p role="status" aria-live="polite" className="text-xs">
      {state.status === "error" && <span className="text-danger">{state.errors?.text ?? state.message}</span>}
      {(state.status === "saved" || state.status === "unchanged") && <span className="text-muted">{state.message}</span>}
    </p>
  );
}

export function AddChecklistItemForm({ action, enabled, topicLabel }: { action: Action; enabled: boolean; topicLabel: string }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const id = useId();
  return (
    <form action={formAction} className="space-y-1.5">
      <label htmlFor={id} className="label-caps block text-muted">
        Add an item to {topicLabel}
      </label>
      <textarea
        id={id}
        name="text"
        rows={2}
        disabled={!enabled}
        defaultValue={state.status === "error" ? (state.values?.text ?? "") : ""}
        aria-invalid={state.errors?.text ? true : undefined}
        className={input}
      />
      <button type="submit" disabled={!enabled || pending} className={`${button} btn-primary`}>
        Add item
      </button>
      <Status state={state} />
    </form>
  );
}

/** The item's text always reads in full; Legal edits it behind an "Edit" disclosure. */
export function ChecklistItemControls({
  editAction,
  archiveAction,
  text,
  archived,
  enabled,
}: {
  editAction: Action;
  archiveAction: (prev: FormState) => Promise<FormState>;
  text: string;
  archived: boolean;
  enabled: boolean;
}) {
  const [state, formAction, pending] = useActionState(editAction, IDLE);
  const [archiveState, archiveFormAction, archiving] = useActionState(archiveAction, IDLE);
  const id = useId();
  return (
    <div className="space-y-1.5">
      <p className={`text-sm ${archived ? "text-muted line-through" : ""}`}>{text}</p>
      {enabled && (
        <div className="flex flex-wrap items-start gap-3">
          {!archived && (
            <details className="min-w-0 flex-1" open={state.status === "error"}>
              <summary className="cursor-pointer text-xs font-bold text-ink underline">Edit</summary>
              <form action={formAction} className="mt-1.5 space-y-1.5">
                <label htmlFor={id} className="sr-only">
                  Checklist item text
                </label>
                <textarea
                  id={id}
                  name="text"
                  rows={3}
                  defaultValue={state.status === "error" ? (state.values?.text ?? text) : text}
                  aria-invalid={state.errors?.text ? true : undefined}
                  className={input}
                />
                <button type="submit" disabled={pending} className={`${button} btn-secondary`}>
                  Save
                </button>
              </form>
            </details>
          )}
          <form action={archiveFormAction}>
            <button type="submit" disabled={archiving} className="text-xs font-bold text-ink underline disabled:opacity-60">
              {archived ? "Restore" : "Archive"}
            </button>
          </form>
        </div>
      )}
      <Status state={state.status !== "idle" ? state : archiveState} />
    </div>
  );
}
