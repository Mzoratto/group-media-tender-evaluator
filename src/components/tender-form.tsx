"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CHANNEL_LABELS, CHANNELS, type Channel } from "@/domain/calc";
import { COUNTRIES, countryName } from "@/domain/countries";
import { CATEGORY_LABELS, TENDER_TYPE_LABELS } from "@/domain/labels";
import { splitTotal, TENDER_CATEGORIES, TENDER_TYPES } from "@/domain/tender-input";
import type { ConfirmableFormState } from "@/lib/form-state";
import { describedBy, FieldError, fieldId, TextField, type Ctx } from "./form-fields";

// The tender setup form (slice 08), for a new tender and for editing one. Every value is held here, so nothing is
// lost when the server sends errors back; the server validates everything again (src/domain/tender-input.ts).
// Sums update as the buyer types: channel splits per country and criteria weights must each reach exactly 100.

export type CriterionRow = { key: string; id: string; name: string; description: string; kind: string; method: string; weight: string };
export type TenderFormValues = {
  reference: string;
  title: string;
  type: string;
  category: string;
  contractMonths: string;
  paymentDays: string;
  noticeDays: string;
  auditRights: boolean;
  baselineEur: string;
  baselineLabel: string;
  criteriaFixedOn: string;
  /** The ticked countries. */
  countries: string[];
  budget: Record<string, string>;
  split: Record<string, Record<Channel, string>>;
  fx: Record<string, { rate: string; date: string; source: string }>;
  criteria: CriterionRow[];
};

type Props = {
  mode: "create" | "edit";
  initial: TenderFormValues;
  action: (prev: ConfirmableFormState, data: FormData) => Promise<ConfirmableFormState>;
  /** Edit only: countries where offers have fields (removing one asks first), and criteria people scored. */
  countriesWithOfferFields?: string[];
  scoredCriterionIds?: string[];
  /**
   * Edit only: set while quality scores are locked (owner, after PR #23). The criteria are shown read-only and sent as
   * they are, so the rest of the setup can still be saved; unlocking on the Scoring tab reopens them.
   */
  criteriaLock?: { reason: string; unlockHref: string } | null;
};

function LockedCriteria({ rows, lock }: { rows: CriterionRow[]; lock: { reason: string; unlockHref: string } }) {
  return (
    <>
      <p role="note" className="rounded-card bg-ask-bg p-3 text-sm text-ask-fg">
        {lock.reason}{" "}
        <Link href={lock.unlockHref} className="font-bold underline">
          Unlock the scores on the Scoring tab
        </Link>
      </p>
      <ol className="divide-y divide-line rounded-control border border-line" aria-label="Evaluation criteria (locked)">
        {rows.map((c, i) => (
          <li key={c.key} className="flex flex-wrap items-baseline justify-between gap-2 p-3 text-sm">
            {(["id", "name", "kind", "method", "weight", "description"] as const).map((f) => (
              <input key={f} type="hidden" name={`criteria.${i}.${f}`} value={c[f]} />
            ))}
            <span className="font-bold">{c.name}</span>
            <span className="text-muted">
              {c.kind === "commercial" ? "Commercial" : "Quality"} · {c.method === "price_formula" ? "price formula" : "people, 1 to 5"} · weight{" "}
              <span className="font-extrabold tabular-nums text-ink">{c.weight}</span>
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

const EVEN_SPLIT: Record<Channel, string> = { tv: "20", online_video: "20", display: "20", paid_social: "20", ooh: "20" };

function Section({ n, title, intro, children }: { n: number; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    // first-of-type: the form also holds the server action's hidden inputs before the first section.
    <fieldset className="space-y-4 border-t border-line pt-5 first-of-type:border-t-0 first-of-type:pt-0">
      <legend className="sr-only">
        {n}. {title}
      </legend>
      <div aria-hidden className="space-y-1">
        <h2 className="text-lg font-black tracking-tight">
          {n}. {title}
        </h2>
        {intro && <p className="max-w-3xl text-sm text-muted">{intro}</p>}
      </div>
      {children}
    </fieldset>
  );
}

/** What is left to allocate, in words, with a pill: never colour alone. */
function Remaining({ total, unit, decimals }: { total: number | null; unit: string; decimals: number }) {
  if (total === null) return <span className="pill pill-warn">Not a number yet</span>;
  const left = Math.round((100 - total) * 100) / 100;
  if (left === 0) return <span className="pill pill-ok">Sums to 100{unit} ✓</span>;
  return <span className="pill pill-warn">{left > 0 ? `${left.toFixed(decimals)}${unit} left to allocate` : `${(-left).toFixed(decimals)}${unit} over 100`}</span>;
}

export function TenderForm({ mode, initial, action, countriesWithOfferFields = [], scoredCriterionIds = [], criteriaLock = null }: Props) {
  const base = useId();
  const [state, formAction, pending] = useActionState(action, { status: "idle" } as ConfirmableFormState);
  const [v, setV] = useState(initial);
  const [nextKey, setNextKey] = useState(initial.criteria.length);
  const errors = state.status === "error" ? (state.errors ?? {}) : {};
  const ctx: Ctx = { base, errors };
  const errorCount = Object.keys(errors).length;
  // The button sits at the end of a long form: when errors come back, take the reader to their summary.
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === "error" && state.errors && Object.keys(state.errors).length > 0) summary.current?.focus();
  }, [state]);
  const set = <K extends keyof TenderFormValues>(key: K, value: TenderFormValues[K]) => setV((prev) => ({ ...prev, [key]: value }));

  const ticked = COUNTRIES.filter((c) => v.countries.includes(c.code));
  const currencies = [...new Set(ticked.map((c) => c.currency))].filter((c) => c !== "EUR");
  const weightTotal = v.criteria.every((c) => /^\d+$/.test(c.weight.trim())) ? v.criteria.reduce((n, c) => n + Number(c.weight), 0) : null;
  const removedWithFields = countriesWithOfferFields.filter((c) => !v.countries.includes(c));

  const toggleCountry = (code: string, on: boolean) =>
    setV((prev) => ({
      ...prev,
      countries: on ? [...prev.countries, code] : prev.countries.filter((c) => c !== code),
      split: prev.split[code] ? prev.split : { ...prev.split, [code]: EVEN_SPLIT },
    }));
  const setSplit = (code: string, ch: Channel, value: string) => setV((prev) => ({ ...prev, split: { ...prev.split, [code]: { ...(prev.split[code] ?? EVEN_SPLIT), [ch]: value } } }));
  const setFx = (cur: string, key: "rate" | "date" | "source", value: string) =>
    setV((prev) => ({ ...prev, fx: { ...prev.fx, [cur]: { ...(prev.fx[cur] ?? { rate: "", date: "", source: "" }), [key]: value } } }));
  const setCriterion = (key: string, patch: Partial<CriterionRow>) => setV((prev) => ({ ...prev, criteria: prev.criteria.map((c) => (c.key === key ? { ...c, ...patch } : c)) }));
  const addCriterion = () => {
    setV((prev) => ({ ...prev, criteria: [...prev.criteria, { key: `new-${nextKey}`, id: "", name: "", description: "", kind: "quality", method: "hand_scored", weight: "0" }] }));
    setNextKey((k) => k + 1);
  };
  const removeCriterion = (key: string) => setV((prev) => ({ ...prev, criteria: prev.criteria.filter((c) => c.key !== key) }));

  return (
    <form action={formAction} className="card space-y-6 p-5" aria-label={mode === "create" ? "New tender" : "Tender setup"} noValidate>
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

      <Section n={1} title="Tender" intro="The reference is fictional and stored with the tender (D49). New tenders are never test samples.">
        <div className="grid gap-4 md:grid-cols-[12rem_minmax(0,1fr)]">
          <TextField ctx={ctx} name="reference" label="Reference" value={v.reference} onChange={(s) => set("reference", s)} hint="DEMO-YYYY-NN" autoComplete="off" />
          <TextField ctx={ctx} name="title" label="Title" value={v.title} onChange={(s) => set("title", s)} maxLength={160} autoComplete="off" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="space-y-1">
            <legend className="label-caps text-muted">Type</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {TENDER_TYPES.map((t) => (
                <label key={t} className="flex items-center gap-1.5">
                  <input type="radio" name="type" value={t} checked={v.type === t} onChange={() => set("type", t)} />
                  {TENDER_TYPE_LABELS[t]}
                </label>
              ))}
            </div>
            <FieldError ctx={ctx} name="type" />
          </fieldset>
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
              {TENDER_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </select>
            <FieldError ctx={ctx} name="category" />
          </div>
        </div>
      </Section>

      <Section n={2} title="Countries and media plan" intro="For each country: the expected annual net media budget in its currency, and its split by channel, which must sum to 100%.">
        <fieldset className="space-y-1">
          <legend className="label-caps text-muted">Countries in scope</legend>
          <div className="flex flex-wrap gap-2">
            {COUNTRIES.map((c) => (
              <label key={c.code} className="flex items-center gap-1.5 rounded-control border border-input-line px-3 py-1.5 text-sm has-checked:border-carbon has-checked:bg-subtle">
                <input type="checkbox" name="countries" value={c.code} checked={v.countries.includes(c.code)} onChange={(e) => toggleCountry(c.code, e.target.checked)} />
                {c.name}
              </label>
            ))}
          </div>
          <FieldError ctx={ctx} name="countries" />
        </fieldset>
        {mode === "edit" && removedWithFields.length > 0 && (
          <p className="text-sm text-warn-fg">
            {removedWithFields.map(countryName).join(", ")} {removedWithFields.length === 1 ? "has" : "have"} offer fields. Saving asks you to confirm first.
          </p>
        )}
        <div className="space-y-3">
          {ticked.map((c) => {
            const split = v.split[c.code] ?? EVEN_SPLIT;
            const total = splitTotal(CHANNELS.map((ch) => split[ch]));
            return (
              <div key={c.code} className="space-y-3 rounded-control border border-line bg-subtle p-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <h3 className="font-extrabold">{c.name}</h3>
                  <span aria-live="polite">
                    <span className="sr-only">{c.name} channel split: </span>
                    <Remaining total={total ? total.toNumber() : null} unit="%" decimals={2} />
                  </span>
                </div>
                <TextField
                  ctx={ctx}
                  name={`budget.${c.code}`}
                  label={`Annual net media budget (${c.currency})`}
                  value={v.budget[c.code] ?? ""}
                  onChange={(s) => set("budget", { ...v.budget, [c.code]: s })}
                  inputMode="decimal"
                  className="max-w-xs"
                />
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {CHANNELS.map((ch) => (
                    <div key={ch} className="space-y-1">
                      <label htmlFor={fieldId(ctx, `split.${c.code}.${ch}`)} className="label-caps block text-muted">
                        {CHANNEL_LABELS[ch]} %<span className="sr-only"> of the {c.name} budget</span>
                      </label>
                      <input
                        id={fieldId(ctx, `split.${c.code}.${ch}`)}
                        name={`split.${c.code}.${ch}`}
                        value={split[ch]}
                        onChange={(e) => setSplit(c.code, ch, e.target.value)}
                        inputMode="decimal"
                        aria-invalid={errors[`split.${c.code}`] ? true : undefined}
                        aria-describedby={describedBy(ctx, `split.${c.code}`)}
                        className="field text-right tabular-nums"
                      />
                    </div>
                  ))}
                </div>
                <FieldError ctx={ctx} name={`split.${c.code}`} />
              </div>
            );
          })}
        </div>
      </Section>

      <Section n={3} title="Requested terms" intro="What the offers are measured against: the contract flags compare each offer's terms with these.">
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField ctx={ctx} name="contractMonths" label="Contract length (months)" value={v.contractMonths} onChange={(s) => set("contractMonths", s)} inputMode="numeric" />
          <TextField ctx={ctx} name="paymentDays" label="Payment terms (days)" value={v.paymentDays} onChange={(s) => set("paymentDays", s)} inputMode="numeric" />
          <TextField ctx={ctx} name="noticeDays" label="Maximum notice period (days)" value={v.noticeDays} onChange={(s) => set("noticeDays", s)} inputMode="numeric" />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="auditRights" value="yes" checked={v.auditRights} onChange={(e) => set("auditRights", e.target.checked)} />
          Audit rights required
        </label>
      </Section>

      <Section n={4} title="Savings baseline" intro="What the group would pay without this tender (D17). Savings are the baseline minus the recommended option's total.">
        <div className="grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)]">
          <TextField ctx={ctx} name="baselineEur" label="Baseline (EUR)" value={v.baselineEur} onChange={(s) => set("baselineEur", s)} inputMode="decimal" />
          <TextField
            ctx={ctx}
            name="baselineLabel"
            label="What it is"
            value={v.baselineLabel}
            onChange={(s) => set("baselineLabel", s)}
            maxLength={120}
            hint="For example: 2026 contracted rates applied to the 2027 plan"
          />
        </div>
      </Section>

      <Section
        n={5}
        title="Exchange rates"
        intro={
          currencies.length === 0
            ? "Every country in scope uses EUR: no rate is needed."
            : "One rate per currency in scope, as local currency per 1 EUR. Suggested from the latest tender; check them before saving."
        }
      >
        {currencies.map((cur) => {
          const r = v.fx[cur] ?? { rate: "", date: "", source: "" };
          return (
            <div key={cur} className="grid gap-3 sm:grid-cols-[10rem_11rem_minmax(0,1fr)]">
              <TextField ctx={ctx} name={`fx.${cur}.rate`} label={`${cur} per EUR`} value={r.rate} onChange={(s) => setFx(cur, "rate", s)} inputMode="decimal" />
              <TextField ctx={ctx} name={`fx.${cur}.date`} label={`${cur} rate date`} type="date" value={r.date} onChange={(s) => setFx(cur, "date", s)} />
              <TextField ctx={ctx} name={`fx.${cur}.source`} label={`${cur} rate source`} value={r.source} onChange={(s) => setFx(cur, "source", s)} maxLength={80} />
            </div>
          );
        })}
      </Section>

      <Section
        n={6}
        title="Evaluation criteria"
        intro="Whole-number weights summing to 100. Exactly one criterion is the price formula (commercial); the others are scored 1 to 5 by named people."
      >
        <div className="flex flex-wrap items-center gap-3">
          <span aria-live="polite">
            <span className="sr-only">Criteria weights: </span>
            <Remaining total={weightTotal} unit=" points" decimals={0} />
          </span>
          <FieldError ctx={ctx} name="criteria" />
        </div>
        {criteriaLock ? (
          <LockedCriteria rows={v.criteria} lock={criteriaLock} />
        ) : (
        <>
        <ol className="space-y-3">
          {v.criteria.map((c, i) => {
            const scored = c.id !== "" && scoredCriterionIds.includes(c.id);
            return (
              <li key={c.key} className="space-y-3 rounded-control border border-line p-4">
                <input type="hidden" name={`criteria.${i}.id`} value={c.id} />
                <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_9rem_11rem_6rem]">
                  <TextField ctx={ctx} name={`criteria.${i}.name`} label={`Criterion ${i + 1}`} value={c.name} onChange={(s) => setCriterion(c.key, { name: s })} maxLength={80} />
                  <div className="space-y-1">
                    <label htmlFor={fieldId(ctx, `criteria.${i}.kind`)} className="label-caps block text-muted">
                      Kind
                    </label>
                    <select id={fieldId(ctx, `criteria.${i}.kind`)} name={`criteria.${i}.kind`} value={c.kind} onChange={(e) => setCriterion(c.key, { kind: e.target.value })} className="field">
                      <option value="commercial">Commercial</option>
                      <option value="quality">Quality</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor={fieldId(ctx, `criteria.${i}.method`)} className="label-caps block text-muted">
                      Scored by
                    </label>
                    <select
                      id={fieldId(ctx, `criteria.${i}.method`)}
                      name={`criteria.${i}.method`}
                      value={c.method}
                      onChange={(e) => setCriterion(c.key, { method: e.target.value })}
                      className="field"
                    >
                      <option value="price_formula">Price formula</option>
                      <option value="hand_scored">People, 1 to 5</option>
                    </select>
                  </div>
                  <TextField ctx={ctx} name={`criteria.${i}.weight`} label="Weight" value={c.weight} onChange={(s) => setCriterion(c.key, { weight: s })} inputMode="numeric" />
                </div>
                <div className="space-y-1">
                  <label htmlFor={fieldId(ctx, `criteria.${i}.description`)} className="label-caps block text-muted">
                    What it covers
                  </label>
                  <textarea
                    id={fieldId(ctx, `criteria.${i}.description`)}
                    name={`criteria.${i}.description`}
                    value={c.description}
                    onChange={(e) => setCriterion(c.key, { description: e.target.value })}
                    rows={2}
                    maxLength={300}
                    className="field"
                    aria-invalid={errors[`criteria.${i}.description`] ? true : undefined}
                    aria-describedby={describedBy(ctx, `criteria.${i}.description`)}
                  />
                  <FieldError ctx={ctx} name={`criteria.${i}.description`} />
                </div>
                {scored ? (
                  <p className="text-xs text-muted">People have scored this criterion: it can be renamed or reweighted, not removed.</p>
                ) : (
                  <button type="button" onClick={() => removeCriterion(c.key)} className="btn btn-secondary text-xs" aria-label={`Remove criterion ${c.name || i + 1}`}>
                    Remove
                  </button>
                )}
              </li>
            );
          })}
        </ol>
        <button type="button" onClick={addCriterion} className="btn btn-secondary">
          Add a criterion
        </button>
        </>
        )}
        {mode === "create" ? (
          <TextField
            ctx={ctx}
            name="criteriaFixedOn"
            label="Criteria fixed on"
            type="date"
            value={v.criteriaFixedOn}
            onChange={(s) => set("criteriaFixedOn", s)}
            hint="The workspace says the criteria were fixed before offers were opened only if this date is before every offer (D50)."
            className="max-w-sm"
          />
        ) : (
          <div className="space-y-1 text-sm">
            <input type="hidden" name="criteriaFixedOn" value={v.criteriaFixedOn} />
            <p>
              <span className="label-caps text-muted">Criteria fixed on</span> <span className="font-bold">{v.criteriaFixedOn}</span>
            </p>
            <p className="text-xs text-muted">Changing a criterion moves this date to today, audited; offers received earlier then show a warning (D50).</p>
          </div>
        )}
      </Section>

      {state.confirm && (
        <div role="alert" className="space-y-2 rounded-control border border-warn-fg p-4 text-sm">
          <p className="font-bold">
            {state.confirm.countries.map(countryName).join(", ")} {state.confirm.countries.length === 1 ? "has" : "have"} offer fields. Removing{" "}
            {state.confirm.countries.length === 1 ? "it" : "them"} takes those fields out of the cost comparison; the fields themselves are kept.
          </p>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="confirmRemoval" value="yes" />
            Remove {state.confirm.countries.map(countryName).join(", ")} from this tender
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Saving…" : mode === "create" ? "Create tender" : "Save setup"}
        </button>
        <p className="text-xs text-muted">
          {mode === "create" ? "Creates the tender, takes the reference CPM snapshot (D3) and writes one audit row." : "Every change is audited field by field."}
        </p>
      </div>
    </form>
  );
}
