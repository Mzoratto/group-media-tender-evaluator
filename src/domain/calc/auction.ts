import type Decimal from "decimal.js";
import { formatMoney } from "./format";
import { toEur, type EurConversion } from "./fx";
import type { FxRate } from "./types";

// E-auction savings (slice 12): a reverse e-auction recorded round by round. Saving = lowest opening bid − lowest
// final bid, in the auction currency, in EUR (tender FX table) and in % of the lowest opening bid. Never names a winner.

export type AuctionBid = { participantId: string; round: number; amount: Decimal };

export type AuctionSavings = {
  /** Lowest bid in round 1. */
  lowestOpening: Decimal;
  lowestOpeningParticipantId: string;
  /** Lowest of the participants' final bids (each participant's last recorded round). */
  lowestFinal: Decimal;
  lowestFinalParticipantId: string;
  /** lowestOpening − lowestFinal. */
  savingAmount: Decimal;
  /** savingAmount / lowestOpening × 100, in percent units. */
  savingPct: Decimal;
  /** Set when two or more participants ended on the lowest final bid: how the tie was broken. */
  tieNote: string | null;
};

export type AuctionSavingsOptions = {
  /** Participant names, for alphabetical tie-breaks and the tie note; the id is used when a name is missing. */
  names?: Record<string, string>;
  /** Currency for the amounts in the tie note. */
  currency?: string;
};

/** Each participant's bids, ordered by round. */
function byParticipant(bids: AuctionBid[]): Map<string, AuctionBid[]> {
  const out = new Map<string, AuctionBid[]>();
  for (const b of bids) out.set(b.participantId, [...(out.get(b.participantId) ?? []), b]);
  for (const list of out.values()) list.sort((a, b) => a.round - b.round);
  return out;
}

/** The lowest bid in each round, with every participant who bid it. */
export function lowestPerRound(bids: AuctionBid[]): Map<number, { amount: Decimal; participantIds: string[] }> {
  const out = new Map<number, { amount: Decimal; participantIds: string[] }>();
  for (const b of bids) {
    const current = out.get(b.round);
    if (!current || b.amount.lessThan(current.amount)) out.set(b.round, { amount: b.amount, participantIds: [b.participantId] });
    else if (b.amount.equals(current.amount)) current.participantIds.push(b.participantId);
  }
  return out;
}

/** Null when no bids are recorded or round 1 has none. */
export function auctionSavings(bids: AuctionBid[], options: AuctionSavingsOptions = {}): AuctionSavings | null {
  const opening = lowestPerRound(bids.filter((b) => b.round === 1)).get(1);
  if (!opening) return null;
  const name = (id: string) => options.names?.[id] ?? id;
  const alphabetical = (a: string, b: string) => name(a).localeCompare(name(b)) || a.localeCompare(b);
  const openingId = [...opening.participantIds].sort(alphabetical)[0];

  // A participant's final bid is the bid of its last recorded round, even when it skipped later rounds.
  const finals = [...byParticipant(bids)].map(([participantId, list]) => {
    const last = list[list.length - 1];
    // The first round of the unbroken run of final-amount bids at the end: 100 → 90 → 100 reached 100 in round 3.
    let start = list.length - 1;
    while (start > 0 && list[start - 1].amount.equals(last.amount)) start--;
    const reachedIn = list[start].round;
    return { participantId, amount: last.amount, reachedIn };
  });
  const lowestFinal = finals.reduce((min, f) => (f.amount.lessThan(min) ? f.amount : min), finals[0].amount);
  const tied = finals.filter((f) => f.amount.equals(lowestFinal)).sort((a, b) => a.reachedIn - b.reachedIn || alphabetical(a.participantId, b.participantId));
  const first = tied[0];

  let tieNote: string | null = null;
  if (tied.length > 1) {
    const amount = options.currency ? formatMoney(lowestFinal, options.currency) : lowestFinal.toFixed(2);
    const names = tied.map((t) => name(t.participantId)).join(", ");
    const byRound = tied[1].reachedIn > first.reachedIn;
    tieNote = byRound
      ? `Tie: ${names} ended on ${amount}. ${name(first.participantId)} reached it first, in round ${first.reachedIn}, so its bid is shown as the lowest final bid.`
      : `Tie: ${names} ended on ${amount}, reached in the same round. ${name(first.participantId)} is shown as the lowest final bid by alphabetical order only.`;
  }

  const savingAmount = opening.amount.minus(lowestFinal);
  return {
    lowestOpening: opening.amount,
    lowestOpeningParticipantId: openingId,
    lowestFinal,
    lowestFinalParticipantId: first.participantId,
    savingAmount,
    savingPct: savingAmount.dividedBy(opening.amount).times(100),
    tieNote,
  };
}

export type AuctionSavingsEur = { lowestOpening: EurConversion; lowestFinal: EurConversion; saving: EurConversion };

/** The savings in EUR with the tender's rate for the auction currency; each value carries its formula. */
export function auctionSavingsInEur(savings: AuctionSavings, fx: FxRate): AuctionSavingsEur {
  return { lowestOpening: toEur(savings.lowestOpening, fx), lowestFinal: toEur(savings.lowestFinal, fx), saving: toEur(savings.savingAmount, fx) };
}
