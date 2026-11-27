"use client";

import { useActionState, useId } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const input = "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm aria-[invalid=true]:border-red-600 disabled:bg-slate-50";
const button =
  "rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2";

function Status({ state }: { state: FormState }) {
  return (
    <p role="status" aria-live="polite" className="text-xs">
      {state.status === "error" && <span className="text-red-700">{state.errors?.text ?? state.message}</span>}
      {(state.status === "saved" || state.status === "unchanged") && <span className="text-slate-600">{state.message}</span>}
    </p>
  );
}

export function AddChecklistItemForm({ action, enabled, topicLabel }: { action: Action; enabled: boolean; topicLabel: string }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const id = useId();
  return (
    <form action={formAction} className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium text-slate-700">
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
      <button type="submit" disabled={!enabled || pending} className={`${button} bg-slate-900 text-white hover:bg-slate-700`}>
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
      <p className={`text-sm ${archived ? "text-slate-500 line-through" : ""}`}>{text}</p>
      {enabled && (
        <div className="flex flex-wrap items-start gap-3">
          {!archived && (
            <details className="min-w-0 flex-1" open={state.status === "error"}>
              <summary className="cursor-pointer text-xs font-medium text-slate-700 underline">Edit</summary>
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
                <button type="submit" disabled={pending} className={`${button} bg-white text-slate-900 ring-1 ring-slate-300 hover:bg-slate-50`}>
                  Save
                </button>
              </form>
            </details>
          )}
          <form action={archiveFormAction}>
            <button type="submit" disabled={archiving} className="text-xs font-medium text-slate-700 underline disabled:opacity-60">
              {archived ? "Restore" : "Archive"}
            </button>
          </form>
        </div>
      )}
      <Status state={state.status !== "idle" ? state : archiveState} />
    </div>
  );
}
