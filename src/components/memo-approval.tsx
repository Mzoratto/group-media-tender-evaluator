"use client";

import { useActionState, useId } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

const input = "field disabled:bg-subtle";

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
        <div id={`${id}-blockers`} className="rounded-card bg-warn-bg p-3 text-sm text-warn-fg">
          <p className="font-extrabold">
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
          <label htmlFor={`${id}-option`} className="label-caps block text-muted">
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
          {state.errors?.option && <p className="text-xs text-danger">{state.errors.option}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-comment`} className="label-caps block text-muted">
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
          {state.errors?.comment && <p className="text-xs text-danger">{state.errors.comment}</p>}
        </div>
        <button
          type="submit"
          className="btn btn-accent"
        >
          {pending ? "Approving…" : `Approve as ${approverName}`}
        </button>
      </fieldset>
      <p role="status" aria-live="polite" className="text-xs">
        {state.status === "error" && state.message && <span className="text-danger">{state.message}</span>}
        {state.status === "saved" && <span className="text-muted">{state.message}</span>}
      </p>
    </form>
  );
}

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="btn btn-secondary print:hidden">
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
        <label htmlFor={`${id}-option`} className="label-caps block text-muted">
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
        {state.errors?.option && <p className="text-xs text-danger">{state.errors.option}</p>}
      </div>
      <div className="space-y-1">
        <label htmlFor={`${id}-reasons`} className="label-caps block text-muted">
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
        {state.errors?.reasons && <p className="text-xs text-danger">{state.errors.reasons}</p>}
      </div>
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary"
      >
        {pending ? "Saving…" : current ? "Update proposal" : "Save proposal"}
      </button>
      <p role="status" aria-live="polite" className="text-xs">
        {state.status === "error" && state.message && <span className="text-danger">{state.message}</span>}
        {(state.status === "saved" || state.status === "unchanged") && <span className="text-muted">{state.message}</span>}
      </p>
    </form>
  );
}
