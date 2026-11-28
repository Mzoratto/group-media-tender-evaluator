import type Decimal from "decimal.js";
import { CURRENCIES, formatMoney, type Currency } from "@/domain/calc";
import { isCalendarDate, parseDecimal, type ParsedFields } from "@/domain/edit-rules";

// E-auction log validation (slice 12, pure). The mutations run the same checks again inside their transaction.

export const MAX_LOT_LENGTH = 300;
export const MAX_BID_NOTE_LENGTH = 300;

export type AuctionInput = { lot: string; currency: Currency; heldOn: string };
export type RawAuctionInput = { lot: string; currency: string; heldOn: string };

/** `currencies`: those in the tender's FX table, so the savings can be shown in EUR. */
export function parseAuctionInput(raw: RawAuctionInput, currencies: readonly string[], today: string): ParsedFields<AuctionInput, keyof AuctionInput> {
  const errors: Partial<Record<keyof AuctionInput, string>> = {};
  const lot = raw.lot.trim();
  if (!lot) errors.lot = "Describe the lot.";
  else if (lot.length > MAX_LOT_LENGTH) errors.lot = `Keep the lot to ${MAX_LOT_LENGTH} characters.`;
  if (!(CURRENCIES as readonly string[]).includes(raw.currency)) errors.currency = "Choose a currency.";
  else if (!currencies.includes(raw.currency)) errors.currency = `The tender's exchange rates have no ${raw.currency} rate. Add it in Setup first.`;
  if (!isCalendarDate(raw.heldOn)) errors.heldOn = "Enter the date the auction was held.";
  else if (raw.heldOn > today) errors.heldOn = "The auction date cannot be in the future.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { lot, currency: raw.currency as Currency, heldOn: raw.heldOn } };
}

export type RawBid = { participantId: string; amount: string; note: string };
export type RoundBid = { participantId: string; amount: string; note: string | null };

/** Form field names for one participant's bid, so errors land beside the right input. */
export const bidField = (participantId: string, part: "amount" | "note") => `${part}-${participantId}`;

/**
 * Bids for one round. An empty amount means no bid from that participant this round. Amounts > 0 with up to 2
 * decimals. A bid higher than the participant's previous bid (`previous`, by participant id) needs a note.
 */
export function parseRoundBids(
  raw: RawBid[],
  previous: ReadonlyMap<string, Decimal>,
  currency: string,
  names: Record<string, string> = {},
): ParsedFields<RoundBid[], string> {
  const errors: Record<string, string> = {};
  const bids: RoundBid[] = [];
  for (const r of raw) {
    const amountText = r.amount.trim();
    const note = r.note.trim() || null;
    if (!amountText) {
      if (note) errors[bidField(r.participantId, "note")] = "Enter a bid amount for this note, or clear the note.";
      continue;
    }
    const amount = parseDecimal(amountText, 2);
    if (!amount || !amount.greaterThan(0)) {
      errors[bidField(r.participantId, "amount")] = "Enter an amount above 0, with up to 2 decimals and no thousands separators.";
      continue;
    }
    if (note && note.length > MAX_BID_NOTE_LENGTH) {
      errors[bidField(r.participantId, "note")] = `Keep the note to ${MAX_BID_NOTE_LENGTH} characters.`;
      continue;
    }
    const before = previous.get(r.participantId);
    if (before && amount.greaterThan(before) && !note) {
      errors[bidField(r.participantId, "note")] =
        `${names[r.participantId] ?? "This participant"} bid more than its previous bid (${formatMoney(before, currency)}). Add a note saying why.`;
      continue;
    }
    bids.push({ participantId: r.participantId, amount: amount.toFixed(2), note });
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  if (bids.length === 0) return { ok: false, errors: { round: "Enter at least one bid." } };
  return { ok: true, value: bids };
}
