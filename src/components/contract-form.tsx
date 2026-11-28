"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { contractTimeline, MAX_NOTICE_DAYS, MAX_RENEWAL_MONTHS, type RawContractForm } from "@/domain/contracts";
import { COUNTRIES, countryCurrency } from "@/domain/countries";
import { isCalendarDate } from "@/domain/edit-rules";
import { CATEGORY_LABELS } from "@/domain/labels";
import { TENDER_CATEGORIES } from "@/domain/tender-input";
import type { FormState } from "@/lib/form-state";
import { describedBy, FieldError, fieldId, TextField, type Ctx } from "./form-fields";

// Add or edit a contract (slice 10). Every value is held here, so nothing is lost when the server sends errors
// back; the server validates everything again (src/domain/contracts.ts). The notice deadline and what follows from
// it are previewed as the buyer types, counted from today in Prague.

type Props = {
  mode: "create" | "edit";
  initial: RawContractForm;
  action: (prev: FormState, data: FormData) => Promise<FormState>;
  /** Prague calendar date, from the server. */
  today: string;
  /** False for roles other than procurement: the form shows, disabled, with the reason. */
  enabled: boolean;
};

function Preview({ v, today }: { v: RawContractForm; today: string }) {
  const notice = /^\d+$/.test(v.noticeDays.trim()) ? Number(v.noticeDays) : null;
  const term = /^\d+$/.test(v.renewalTermMonths.trim()) ? Number(v.renewalTermMonths) : null;
  if (!isCalendarDate(v.endDate) || notice === null || notice > MAX_NOTICE_DAYS || (v.autoRenewal && !term)) {
    return <p className="text-sm text-muted">Enter the end date and the notice period to see the notice deadline.</p>;
  }
  const t = contractTimeline({ endDate: v.endDate, noticeDays: notice, autoRenewal: v.autoRenewal, renewalTermMonths: v.autoRenewal ? term : null }, today);
  return <p className={`text-sm font-bold ${t.bucket === "passed" ? "text-warn-fg" : ""}`}>{t.summary}</p>;
}

export function ContractForm({ mode, initial, action, today, enabled }: Props) {
  const base = useId();
  const [state, formAction, pending] = useActionState(action, { status: "idle" } as FormState);
  const [v, setV] = useState(initial);
  const errors = state.status === "error" ? (state.errors ?? {}) : {};
  const ctx: Ctx = { base, errors };
  const errorCount = Object.keys(errors).length;
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === "error" && state.errors && Object.keys(state.errors).length > 0) summary.current?.focus();
  }, [state]);
  const set = <K extends keyof RawContractForm>(key: K, value: RawContractForm[K]) => setV((prev) => ({ ...prev, [key]: value }));
  const currency = v.countryCode ? countryCurrency(v.countryCode) : null;

  return (
    <form action={formAction} className="card space-y-6 p-5" aria-label={mode === "create" ? "New contract" : "Contract"} noValidate>
      {!enabled && (
        <p className="rounded-control bg-ask-bg px-3 py-2 text-sm text-ask-fg">
          Only the procurement role (Petra Valentová, Martin Krejčí) adds and changes contracts. Switch user at the bottom of the sidebar. The role switcher is not
          access control.
        </p>
      )}
      {errorCount > 0 && (
        <div ref={summary} tabIndex={-1} role="alert" className="rounded-control border border-danger p-3 text-sm">
          <p className="font-bold text-danger">{errorCount === 1 ? "One field needs attention; nothing was saved." : `${errorCount} fields need attention; nothing was saved.`}</p>
          <p className="text-muted">Each one is marked below.</p>
        </div>
      )}
      {state.status === "error" && errorCount === 0 && state.message && (
        <p role="alert" className="text-sm font-bold text-danger">
          {state.message}
        </p>
      )}
      {(state.status === "saved" || state.status === "unchanged") && (
        <p role="status" className="text-sm font-bold text-ok-fg">
          {state.message}
        </p>
      )}

      <fieldset disabled={!enabled} className="space-y-5">
        <legend className="sr-only">Contract details</legend>
        <TextField ctx={ctx} name="supplier" label="Supplier" value={v.supplier} onChange={(s) => set("supplier", s)} maxLength={120} autoComplete="off" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor={fieldId(ctx, "countryCode")} className="label-caps block text-muted">
              Country
            </label>
            <select
              id={fieldId(ctx, "countryCode")}
              name="countryCode"
              value={v.countryCode}
              onChange={(e) => set("countryCode", e.target.value)}
              className="field"
              aria-invalid={errors.countryCode ? true : undefined}
              aria-describedby={describedBy(ctx, "countryCode")}
            >
              <option value="">Choose a country…</option>
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.currency})
                </option>
              ))}
            </select>
            <FieldError ctx={ctx} name="countryCode" />
          </div>
          <div className="space-y-1">
            <label htmlFor={fieldId(ctx, "category")} className="label-caps block text-muted">
              Category
            </label>
            <select
              id={fieldId(ctx, "category")}
              name="category"
              value={v.category}
              onChange={(e) => set("category", e.target.value)}
              className="field"
              aria-invalid={errors.category ? true : undefined}
              aria-describedby={describedBy(ctx, "category")}
            >
              <option value="">Choose a category…</option>
              {TENDER_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
            <FieldError ctx={ctx} name="category" />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem_11rem]">
          <TextField
            ctx={ctx}
            name="annualValue"
            label={`Annual value (${currency ?? "local currency"})`}
            value={v.annualValue}
            onChange={(s) => set("annualValue", s)}
            inputMode="decimal"
            autoComplete="off"
          />
          {currency && currency !== "EUR" && (
            <>
              <TextField ctx={ctx} name="fxRate" label={`${currency} per EUR`} value={v.fxRate} onChange={(s) => set("fxRate", s)} inputMode="decimal" autoComplete="off" />
              <TextField ctx={ctx} name="fxDate" label="Rate date" type="date" value={v.fxDate} onChange={(s) => set("fxDate", s)} max={today} />
            </>
          )}
        </div>
        {currency && currency !== "EUR" && <p className="-mt-3 text-xs text-muted">The EUR value uses this rate, stored with the contract; it never changes by itself.</p>}

        <div className="grid gap-4 sm:grid-cols-3">
          <TextField ctx={ctx} name="startDate" label="Start date" type="date" value={v.startDate} onChange={(s) => set("startDate", s)} />
          <TextField ctx={ctx} name="endDate" label="End date" type="date" value={v.endDate} onChange={(s) => set("endDate", s)} />
          <TextField
            ctx={ctx}
            name="noticeDays"
            label="Notice period (days)"
            value={v.noticeDays}
            onChange={(s) => set("noticeDays", s)}
            inputMode="numeric"
            hint={`Days before the end date, 0 to ${MAX_NOTICE_DAYS}`}
          />
        </div>

        <div className="space-y-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="autoRenewal" value="yes" checked={v.autoRenewal} onChange={(e) => set("autoRenewal", e.target.checked)} />
            Renews automatically unless notice is given
          </label>
          {v.autoRenewal && (
            <TextField
              ctx={ctx}
              name="renewalTermMonths"
              label="Each renewal runs for (months)"
              value={v.renewalTermMonths}
              onChange={(s) => set("renewalTermMonths", s)}
              inputMode="numeric"
              hint={`1 to ${MAX_RENEWAL_MONTHS}`}
              className="max-w-xs"
            />
          )}
        </div>

        <div aria-live="polite" className="rounded-control border border-line bg-subtle p-3">
          <p className="label-caps text-muted">Notice deadline (end date minus notice period)</p>
          <Preview v={v} today={today} />
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <button type="submit" disabled={pending || !enabled} className="btn btn-primary">
          {pending ? "Saving…" : mode === "create" ? "Add contract" : "Save changes"}
        </button>
        <p className="text-xs text-muted">{mode === "create" ? "Writes one audit row." : "Every change is audited field by field."}</p>
      </div>
    </form>
  );
}
