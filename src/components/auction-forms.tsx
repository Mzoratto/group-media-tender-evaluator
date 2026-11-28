"use client";

import { useActionState, useId } from "react";
import { bidField, MAX_BID_NOTE_LENGTH, MAX_LOT_LENGTH } from "@/domain/auction";
import { IDLE, type FormState } from "@/lib/form-state";
import { describedBy, FieldError, fieldId, type Ctx } from "./form-fields";

// E-auction log forms (slice 12): record the auction, add participants, record a round, close. The server
// validates everything again; errors come back by field name and show beside their input.

type Action = (prev: FormState, data: FormData) => Promise<FormState>;

function useForm(action: Action) {
  const base = useId();
  const [state, formAction, pending] = useActionState(action, IDLE);
  const ctx: Ctx = { base, errors: state.status === "error" ? (state.errors ?? {}) : {} };
  return { state, formAction, pending, ctx, value: (name: string) => state.values?.[name] ?? "" };
}

function Outcome({ state }: { state: FormState }) {
  return (
    <p role="status" aria-live="polite" className="text-sm">
      {state.status === "error" && state.message && <span className="font-bold text-danger">{state.message}</span>}
      {state.status === "error" && !state.message && state.errors && <span className="font-bold text-danger">Nothing was saved: see the marked fields.</span>}
      {(state.status === "saved" || state.status === "unchanged") && <span className="font-bold text-ok-fg">{state.message}</span>}
    </p>
  );
}

export function CreateAuctionForm({ action, currencies, today, enabled }: { action: Action; currencies: string[]; today: string; enabled: boolean }) {
  const { state, formAction, pending, ctx, value } = useForm(action);
  return (
    <form action={formAction} className="space-y-4" aria-label="Record an auction" noValidate>
      <fieldset disabled={!enabled || pending} className="space-y-4">
        <legend className="sr-only">Auction details</legend>
        <div className="space-y-1">
          <label htmlFor={fieldId(ctx, "lot")} className="label-caps block text-muted">
            Lot
          </label>
          <input
            id={fieldId(ctx, "lot")}
            name="lot"
            defaultValue={value("lot")}
            maxLength={MAX_LOT_LENGTH}
            autoComplete="off"
            className="field"
            aria-invalid={ctx.errors.lot ? true : undefined}
            aria-describedby={describedBy(ctx, "lot")}
          />
          <FieldError ctx={ctx} name="lot" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor={fieldId(ctx, "currency")} className="label-caps block text-muted">
              Currency
            </label>
            <select
              id={fieldId(ctx, "currency")}
              name="currency"
              defaultValue={value("currency") || currencies[0]}
              className="field"
              aria-invalid={ctx.errors.currency ? true : undefined}
              aria-describedby={describedBy(ctx, "currency", `${fieldId(ctx, "currency")}-hint`)}
            >
              {currencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <p id={`${fieldId(ctx, "currency")}-hint`} className="text-xs text-muted">
              Currencies with a rate in the tender&apos;s exchange rates, so the saving shows in EUR.
            </p>
            <FieldError ctx={ctx} name="currency" />
          </div>
          <div className="space-y-1">
            <label htmlFor={fieldId(ctx, "heldOn")} className="label-caps block text-muted">
              Held on
            </label>
            <input
              id={fieldId(ctx, "heldOn")}
              name="heldOn"
              type="date"
              max={today}
              defaultValue={value("heldOn") || today}
              className="field"
              aria-invalid={ctx.errors.heldOn ? true : undefined}
              aria-describedby={describedBy(ctx, "heldOn")}
            />
            <FieldError ctx={ctx} name="heldOn" />
          </div>
        </div>
        <button type="submit" className="btn btn-primary">
          Record an auction
        </button>
      </fieldset>
      <Outcome state={state} />
    </form>
  );
}

export function AddParticipantForm({ action, agencies, enabled }: { action: Action; agencies: { id: string; name: string }[]; enabled: boolean }) {
  const { state, formAction, pending, ctx } = useForm(action);
  if (agencies.length === 0) return <p className="text-sm text-muted">Every agency with an offer in this tender already takes part.</p>;
  return (
    <form action={formAction} className="space-y-2" aria-label="Add a participant">
      <fieldset disabled={!enabled || pending} className="flex flex-wrap items-end gap-2">
        <legend className="sr-only">Add a participant</legend>
        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor={fieldId(ctx, "agencyId")} className="label-caps block text-muted">
            Agency with an offer in this tender
          </label>
          <select
            id={fieldId(ctx, "agencyId")}
            name="agencyId"
            defaultValue=""
            className="field"
            aria-invalid={ctx.errors.agencyId ? true : undefined}
            aria-describedby={describedBy(ctx, "agencyId")}
          >
            <option value="">Choose an agency…</option>
            {agencies.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn btn-secondary">
          Add participant
        </button>
      </fieldset>
      <FieldError ctx={ctx} name="agencyId" />
      <Outcome state={state} />
    </form>
  );
}

export type RoundParticipant = { id: string; name: string; previous: string | null };

export function RecordRoundForm({
  action,
  participants,
  latestRound,
  enabled,
}: {
  action: Action;
  /** `previous`: the participant's last bid, formatted, or null. */
  participants: RoundParticipant[];
  latestRound: number;
  enabled: boolean;
}) {
  const { state, formAction, pending, ctx, value } = useForm(action);
  const next = latestRound + 1;
  return (
    <form action={formAction} className="space-y-4" aria-label="Record a round" noValidate>
      <fieldset disabled={!enabled || pending} className="space-y-4">
        <legend className="sr-only">Bids in one round</legend>
        <div className="max-w-xs space-y-1">
          <label htmlFor={fieldId(ctx, "round")} className="label-caps block text-muted">
            Round
          </label>
          <select
            id={fieldId(ctx, "round")}
            name="round"
            defaultValue={value("round") || String(next)}
            className="field"
            aria-invalid={ctx.errors.round ? true : undefined}
            aria-describedby={describedBy(ctx, "round")}
          >
            <option value={next}>Round {next} (next)</option>
            {latestRound > 0 && <option value={latestRound}>Round {latestRound} again: replaces its bids</option>}
          </select>
          <FieldError ctx={ctx} name="round" />
        </div>
        <p className="text-xs text-muted">
          Leave an amount empty when that participant did not bid in this round. A bid higher than the participant&apos;s previous bid needs a note.
        </p>
        <ul className="space-y-3">
          {participants.map((p) => {
            const amount = bidField(p.id, "amount");
            const note = bidField(p.id, "note");
            const hint = `${fieldId(ctx, amount)}-hint`;
            return (
              <li key={p.id} className="grid gap-2 rounded-card border border-line p-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor={fieldId(ctx, amount)} className="label-caps block text-muted">
                    {p.name}: bid
                  </label>
                  <input
                    id={fieldId(ctx, amount)}
                    name={amount}
                    inputMode="decimal"
                    autoComplete="off"
                    defaultValue={value(amount)}
                    className="field tabular-nums"
                    aria-invalid={ctx.errors[amount] ? true : undefined}
                    aria-describedby={describedBy(ctx, amount, hint)}
                  />
                  <p id={hint} className="text-xs text-muted">
                    {p.previous ? `Previous bid: ${p.previous}` : "No earlier bid"}
                  </p>
                  <FieldError ctx={ctx} name={amount} />
                </div>
                <div className="space-y-1">
                  <label htmlFor={fieldId(ctx, note)} className="label-caps block text-muted">
                    {p.name}: note
                  </label>
                  <input
                    id={fieldId(ctx, note)}
                    name={note}
                    maxLength={MAX_BID_NOTE_LENGTH}
                    autoComplete="off"
                    defaultValue={value(note)}
                    className="field"
                    aria-invalid={ctx.errors[note] ? true : undefined}
                    aria-describedby={describedBy(ctx, note)}
                  />
                  <FieldError ctx={ctx} name={note} />
                </div>
              </li>
            );
          })}
        </ul>
        <button type="submit" className="btn btn-primary">
          Save round
        </button>
      </fieldset>
      <Outcome state={state} />
    </form>
  );
}

export function CloseAuctionForm({ action, enabled, canClose }: { action: Action; enabled: boolean; canClose: boolean }) {
  const { state, formAction, pending } = useForm(action);
  const id = useId();
  return (
    <form action={formAction} className="space-y-2" aria-label="Close the auction">
      <button type="submit" disabled={!enabled || !canClose || pending} aria-describedby={`${id}-why`} className="btn btn-secondary">
        Close the auction
      </button>
      <p id={`${id}-why`} className="text-xs text-muted">
        {canClose
          ? "Closing makes the auction read-only."
          : "Closing needs at least one round with bids from two or more participants. Closing makes the auction read-only."}
      </p>
      <Outcome state={state} />
    </form>
  );
}
