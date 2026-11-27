"use client";

import { useActionState, useId } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const input = "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm aria-[invalid=true]:border-red-600 disabled:bg-slate-50";

/**
 * Approval panel (D23): always visible; locked while blockers exist, and says exactly why. The approver is the
 * acting user from the role switcher, never a typed-in name. No option is preselected.
 */
export function MemoApprovalForm({
  action,
  options,
  blockers,
  approverName,
}: {
  action: Action;
  options: { id: string; label: string; complete: boolean }[];
  blockers: string[];
  approverName: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const id = useId();
  const locked = blockers.length > 0;
  return (
    <form action={formAction} className="space-y-3" aria-describedby={locked ? `${id}-blockers` : undefined}>
      {locked && (
        <div id={`${id}-blockers`} className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-medium">
            Approval opens when every blocker is cleared. {blockers.length} open:
          </p>
          <ul className="mt-1 list-disc pl-5">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      )}
      <fieldset disabled={locked || pending} className="space-y-3">
        <div className="space-y-1">
          <label htmlFor={`${id}-option`} className="block text-xs font-medium text-slate-700">
            Option to approve
          </label>
          <select
            id={`${id}-option`}
            name="option"
            defaultValue={state.values?.option ?? ""}
            aria-invalid={state.errors?.option ? true : undefined}
            className={input}
          >
            <option value="">Choose an option…</option>
            {options.map((o) => (
              <option key={o.id} value={o.id} disabled={!o.complete}>
                {o.label}
                {o.complete ? "" : " (incomplete)"}
              </option>
            ))}
          </select>
          {state.errors?.option && <p className="text-xs text-red-700">{state.errors.option}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-comment`} className="block text-xs font-medium text-slate-700">
            Reason for the decision (required)
          </label>
          <textarea
            id={`${id}-comment`}
            name="comment"
            rows={3}
            defaultValue={state.values?.comment ?? ""}
            aria-invalid={state.errors?.comment ? true : undefined}
            className={input}
          />
          {state.errors?.comment && <p className="text-xs text-red-700">{state.errors.comment}</p>}
        </div>
        <button
          type="submit"
          className="rounded-md bg-emerald-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Approving…" : `Approve as ${approverName}`}
        </button>
      </fieldset>
      <p role="status" aria-live="polite" className="text-xs">
        {state.status === "error" && state.message && <span className="text-red-700">{state.message}</span>}
        {state.status === "saved" && <span className="text-slate-600">{state.message}</span>}
      </p>
    </form>
  );
}

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="rounded-md px-3 py-1.5 text-sm font-medium ring-1 ring-slate-300 hover:bg-slate-50 print:hidden">
      Print or save as PDF
    </button>
  );
}

/** The procurement proposal: a person's proposed option and reasons. Entered by the procurement role only. */
export function ProposalForm({
  action,
  options,
  current,
}: {
  action: Action;
  options: { id: string; label: string }[];
  current: { optionId: string; reasons: string } | null;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const id = useId();
  const values = state.values ?? { option: current?.optionId ?? "", reasons: current?.reasons ?? "" };
  return (
    <form action={formAction} className="space-y-3">
      <div className="space-y-1">
        <label htmlFor={`${id}-option`} className="block text-xs font-medium text-slate-700">
          Proposed option
        </label>
        <select id={`${id}-option`} name="option" defaultValue={values.option ?? ""} aria-invalid={state.errors?.option ? true : undefined} className={input}>
          <option value="">Choose an option…</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
        {state.errors?.option && <p className="text-xs text-red-700">{state.errors.option}</p>}
      </div>
      <div className="space-y-1">
        <label htmlFor={`${id}-reasons`} className="block text-xs font-medium text-slate-700">
          Reasons (required)
        </label>
        <textarea
          id={`${id}-reasons`}
          name="reasons"
          rows={4}
          defaultValue={values.reasons ?? ""}
          aria-invalid={state.errors?.reasons ? true : undefined}
          className={input}
        />
        {state.errors?.reasons && <p className="text-xs text-red-700">{state.errors.reasons}</p>}
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-indigo-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Saving…" : current ? "Update proposal" : "Save proposal"}
      </button>
      <p role="status" aria-live="polite" className="text-xs">
        {state.status === "error" && state.message && <span className="text-red-700">{state.message}</span>}
        {(state.status === "saved" || state.status === "unchanged") && <span className="text-slate-600">{state.message}</span>}
      </p>
    </form>
  );
}
