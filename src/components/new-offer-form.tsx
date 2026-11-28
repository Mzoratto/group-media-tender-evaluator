"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useReducer, useState, type FormEvent } from "react";
import type { StepId, UploadEvent, UploadSummary } from "@/app/tenders/[id]/offers/new/events";
import { checkPastedText, checkUploadFile, MAGIC_BYTES, PASTE_MAX_CHARS, PASTE_MIN_CHARS } from "@/domain/upload-rules";

export type AgencyOption = { id: string; name: string; scope: "group" | "local"; homeCountry: string | null; hasOffer: boolean };

type StepView = { id: StepId; label: string; status: "pending" | "active" | "done" | "failed" };
type Run =
  | { status: "idle" }
  | { status: "running" | "error"; steps: StepView[]; error?: string; field?: string }
  | { status: "done"; steps: StepView[]; summary: UploadSummary };

type Action = { type: "start" } | { type: "reset" } | { type: "fail"; message: string; field?: string } | UploadEvent;

function reduce(run: Run, action: Action): Run {
  const steps = run.status === "idle" ? [] : run.steps;
  switch (action.type) {
    case "start":
      return { status: "running", steps: [] };
    case "reset":
      return { status: "idle" };
    case "steps":
      return { status: "running", steps: action.steps.map((s) => ({ ...s, status: "pending" })) };
    case "step":
      return { status: "running", steps: steps.map((s) => (s.id === action.id ? { ...s, status: action.status } : s)) };
    case "done":
      return { status: "done", steps, summary: action.summary };
    case "error":
    case "fail":
      return {
        status: "error",
        steps: steps.map((s) => (s.status === "active" ? { ...s, status: "failed" } : s)),
        error: action.message,
        field: action.field,
      };
  }
}

function StepMarker({ status }: { status: StepView["status"] }) {
  if (status === "done") return <span aria-hidden className="w-4 text-center font-black text-ok-fg">✓</span>;
  if (status === "failed") return <span aria-hidden className="w-4 text-center font-black text-danger">✕</span>;
  return (
    <span aria-hidden className="flex w-4 justify-center">
      <span className={`size-2.5 rounded-full ${status === "active" ? "bg-accent motion-safe:animate-pulse" : "border border-input-line"}`} />
    </span>
  );
}

const STATUS_TEXT: Record<StepView["status"], string> = { pending: "waiting", active: "in progress", done: "done", failed: "failed" };

function Summary({ summary, onAnother }: { summary: UploadSummary; onAnother: () => void }) {
  const counts = [
    { label: "Verified quotes", n: summary.verified },
    { label: "Unverified quotes", n: summary.unverified },
    { label: "Not stated", n: summary.notStated },
    { label: "Flag suggestions", n: summary.flagSuggestions },
  ];
  return (
    <section aria-labelledby="upload-summary-heading" className="card space-y-3 p-5">
      <h3 id="upload-summary-heading" className="text-base font-extrabold">
        Offer from {summary.agencyName} saved for review
      </h3>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {counts.map((c) => (
          <div key={c.label} className="rounded-control border border-line bg-subtle p-3">
            <dt className="label-caps text-muted">{c.label}</dt>
            <dd className="text-lg font-extrabold tabular-nums">{c.n}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted">
        Fields: {summary.fieldsModel} · Flags: {summary.flagsModel}. Every field and every flag suggestion is pending until a person confirms, corrects or
        dismisses it; none counts before.
      </p>
      {summary.dropped.length > 0 && (
        <div className="space-y-1">
          <p className="text-sm font-bold">Dropped, not saved ({summary.dropped.length}):</p>
          <ul className="list-disc space-y-0.5 pl-5 text-sm">
            {summary.dropped.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Link href={summary.reviewHref} className="btn btn-primary">
          Review the fields
        </Link>
        <button type="button" onClick={onAnother} className="btn btn-secondary">
          Add another offer
        </button>
      </div>
    </section>
  );
}

/**
 * Live upload (slice 09): agency, countries, then a file or pasted text. Posts to the route handler and shows its
 * streamed progress; the summary links into the review screen.
 */
export function NewOfferForm({ tenderId, countries, agencies }: { tenderId: string; countries: { code: string; name: string }[]; agencies: AgencyOption[] }) {
  const id = useId();
  const router = useRouter();
  const [run, dispatch] = useReducer(reduce, { status: "idle" });
  const [agency, setAgency] = useState("");
  const [newScope, setNewScope] = useState<"group" | "local">("group");
  const [newHome, setNewHome] = useState("");
  const [source, setSource] = useState<"upload" | "paste">("upload");
  const [formKey, setFormKey] = useState(0);

  const existing = agencies.find((a) => a.id === agency);
  const localHome = existing ? (existing.scope === "local" ? existing.homeCountry : null) : agency === "new" && newScope === "local" ? newHome || null : null;
  const isLocal = existing ? existing.scope === "local" : agency === "new" && newScope === "local";
  const running = run.status === "running";
  const errorFor = (field: string) => (run.status === "error" && run.field === field ? run.error : undefined);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    // Quick checks here; the server checks everything again.
    if (source === "upload") {
      const file = data.get("file");
      if (!(file instanceof File) || file.size === 0) return dispatch({ type: "fail", message: "Choose a PDF, DOCX or XLSX file, or paste the text.", field: "file" });
      const checked = checkUploadFile({ name: file.name, size: file.size, head: new Uint8Array(await file.slice(0, MAGIC_BYTES).arrayBuffer()) });
      if (!checked.ok) return dispatch({ type: "fail", message: checked.error, field: "file" });
    } else {
      const checked = checkPastedText(String(data.get("text") ?? ""));
      if (!checked.ok) return dispatch({ type: "fail", message: checked.error, field: "text" });
    }
    dispatch({ type: "start" });
    let finished = false;
    try {
      const response = await fetch(`/tenders/${tenderId}/offers/new/extract`, { method: "POST", body: data });
      if (!response.body) throw new Error("no body");
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        for (let nl = buffer.indexOf("\n"); nl !== -1; nl = buffer.indexOf("\n")) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as UploadEvent;
          if (ev.type === "done" || ev.type === "error") finished = true;
          dispatch(ev);
          if (ev.type === "done") router.refresh();
        }
      }
      if (!finished) dispatch({ type: "fail", message: "The connection closed before the server finished. Check the Offers tab before trying again." });
    } catch {
      if (!finished) dispatch({ type: "fail", message: "The server could not be reached. Check the Offers tab before trying again." });
    }
  }

  function another() {
    dispatch({ type: "reset" });
    setAgency("");
    setFormKey((k) => k + 1);
  }

  return (
    <div className="space-y-4">
      {run.status !== "done" && (
        <form key={formKey} onSubmit={submit} className="card space-y-5 p-5" aria-label="Add an offer" noValidate>
          <fieldset disabled={running} className="space-y-5">
            <div className="space-y-1.5">
              <label htmlFor={`${id}-agency`} className="label-caps block text-muted">
                Agency
              </label>
              <select
                id={`${id}-agency`}
                name="agency"
                value={agency}
                onChange={(e) => setAgency(e.target.value)}
                className="field max-w-md"
                required
              >
                <option value="">Choose an agency…</option>
                {agencies.map((a) => (
                  <option key={a.id} value={a.id} disabled={a.hasOffer}>
                    {a.name} ({a.scope === "local" ? `local, ${a.homeCountry}` : "group network"}){a.hasOffer ? " · already has an offer" : ""}
                  </option>
                ))}
                <option value="new">New agency…</option>
              </select>
              <p className="text-xs text-muted">An agency may submit one offer per tender.</p>
            </div>

            {agency === "new" && (
              <fieldset className="space-y-3 rounded-control border border-line bg-subtle p-4">
                <legend className="label-caps px-1 text-muted">New agency</legend>
                <div className="space-y-1">
                  <label htmlFor={`${id}-name`} className="label-caps block text-muted">
                    Name
                  </label>
                  <input id={`${id}-name`} name="newName" required maxLength={80} className="field max-w-md" autoComplete="off" />
                </div>
                <fieldset className="space-y-1">
                  <legend className="label-caps text-muted">Scope</legend>
                  <div className="flex flex-wrap gap-4 text-sm">
                    <label className="flex items-center gap-1.5">
                      <input type="radio" name="newScope" value="group" checked={newScope === "group"} onChange={() => setNewScope("group")} />
                      Group network (several countries)
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input type="radio" name="newScope" value="local" checked={newScope === "local"} onChange={() => setNewScope("local")} />
                      Local agency (one country)
                    </label>
                  </div>
                </fieldset>
                {newScope === "local" && (
                  <div className="space-y-1">
                    <label htmlFor={`${id}-home`} className="label-caps block text-muted">
                      Home country
                    </label>
                    <select id={`${id}-home`} name="newHome" value={newHome} onChange={(e) => setNewHome(e.target.value)} className="field max-w-xs">
                      <option value="">Choose…</option>
                      {countries.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </fieldset>
            )}

            <fieldset className="space-y-1.5">
              <legend className="label-caps text-muted">Countries the offer covers</legend>
              {isLocal ? (
                localHome ? (
                  <p className="text-sm">
                    {countries.find((c) => c.code === localHome)?.name ?? localHome} only: a local agency covers its home country.
                    <input type="hidden" name="countries" value={localHome} />
                  </p>
                ) : (
                  <p className="text-sm text-muted">Choose the home country first.</p>
                )
              ) : (
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
                  {countries.map((c) => (
                    <label key={c.code} className="flex items-center gap-1.5">
                      <input type="checkbox" name="countries" value={c.code} defaultChecked />
                      {c.name}
                    </label>
                  ))}
                </div>
              )}
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="label-caps text-muted">Offer document</legend>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="source" value="upload" checked={source === "upload"} onChange={() => setSource("upload")} />
                  Upload a file
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="source" value="paste" checked={source === "paste"} onChange={() => setSource("paste")} />
                  Paste the text
                </label>
              </div>
              {source === "upload" ? (
                <div className="space-y-1">
                  <label htmlFor={`${id}-file`} className="label-caps block text-muted">
                    File (PDF, DOCX or XLSX, up to 10 MB)
                  </label>
                  <input
                    id={`${id}-file`}
                    type="file"
                    name="file"
                    accept=".pdf,.docx,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    aria-invalid={errorFor("file") ? true : undefined}
                    aria-describedby={`${id}-file-hint`}
                    className="field max-w-md"
                  />
                  <p id={`${id}-file-hint`} className="text-xs text-muted">
                    The text is read on this server; only the text is sent to the model, and the file itself is not kept.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <label htmlFor={`${id}-text`} className="label-caps block text-muted">
                    Offer text ({PASTE_MIN_CHARS.toLocaleString("en-GB")} to {PASTE_MAX_CHARS.toLocaleString("en-GB")} characters)
                  </label>
                  <textarea id={`${id}-text`} name="text" rows={10} aria-invalid={errorFor("text") ? true : undefined} className="field font-mono text-xs" />
                </div>
              )}
            </fieldset>

            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className="btn btn-primary">
                {running ? "Extracting…" : "Extract and save for review"}
              </button>
              <p className="text-xs text-muted">Two live LLM calls: one for the fields, one for the contract terms.</p>
            </div>
          </fieldset>
        </form>
      )}

      <div aria-live="polite" className="space-y-3">
        {run.status !== "idle" && run.steps.length > 0 && (
          <ol className="card space-y-1.5 p-5 text-sm" aria-label="Progress">
            {run.steps.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <StepMarker status={s.status} />
                <span className={s.status === "pending" ? "text-muted" : "text-ink"}>{s.label}</span>
                <span className={s.status === "done" ? "text-xs font-bold text-ok-fg" : "sr-only"}>{STATUS_TEXT[s.status]}</span>
              </li>
            ))}
          </ol>
        )}
        {run.status === "error" && run.error && (
          <p role="alert" className="rounded-control border border-danger bg-card p-3 text-sm text-danger">
            {run.error}
          </p>
        )}
      </div>

      {run.status === "done" && <Summary summary={run.summary} onAnother={another} />}
    </div>
  );
}
