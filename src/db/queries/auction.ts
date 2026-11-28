import type Decimal from "decimal.js";
import { and, asc, count, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { agencies, auctionBids, auctionParticipants, auctions, offers, tenderFxRates, tenders, users } from "@/db/schema";
import {
  auctionSavings,
  auctionSavingsInEur,
  CURRENCIES,
  dec,
  lowestPerRound,
  type AuctionSavings,
  type AuctionSavingsEur,
  type Currency,
  type FxRate,
} from "@/domain/calc";
import type { Reader } from "./tenders";

// E-auction log (slice 12): one auction per tender, its participants, the bid matrix (participants × rounds), the
// lowest bid per round and the saving (lowest opening bid − lowest final bid) in the auction currency, EUR and %.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AuctionStatus = "draft" | "closed";
export type AuctionParticipantView = { id: string; agencyId: string; name: string };
export type AuctionBidView = { participantId: string; round: number; amount: Decimal; note: string | null };

export type AuctionView = {
  id: string;
  tenderId: string;
  lot: string;
  currency: Currency;
  heldOn: string;
  status: AuctionStatus;
  createdByName: string;
  closedByName: string | null;
  closedAt: Date | null;
  /** In agency-name order. */
  participants: AuctionParticipantView[];
  /** Recorded rounds, 1..n. */
  rounds: number[];
  bids: AuctionBidView[];
  /** By participant id, then round. */
  matrix: Record<string, Record<number, AuctionBidView>>;
  lowestPerRound: Record<number, { amount: Decimal; participantIds: string[] }>;
  savings: AuctionSavings | null;
  /** Null when there are no savings yet or the tender has no rate for the auction currency (`fx` is then null). */
  savingsEur: AuctionSavingsEur | null;
  fx: FxRate | null;
  /** Some round has bids from two or more participants: the auction can be closed. */
  canClose: boolean;
};

const createdBy = alias(users, "auction_creator");
const closedBy = alias(users, "auction_closer");

/** The tender's rate for the auction currency. EUR needs none: its rate is 1 even when the table has no EUR row. */
async function readFxRate(reader: Reader, tenderId: string, currency: string, heldOn: string): Promise<FxRate | null> {
  const [row] = await reader
    .select()
    .from(tenderFxRates)
    .where(and(eq(tenderFxRates.tenderId, tenderId), eq(tenderFxRates.currency, currency)));
  if (!row) return currency === "EUR" ? { currency: "EUR", ratePerEur: dec("1"), date: heldOn, source: "EUR needs no conversion" } : null;
  return { currency: row.currency as Currency, ratePerEur: dec(row.ratePerEur), date: row.rateDate, source: row.sourceLabel };
}

/** The tender's auction with its bids and savings, or null when none is recorded. Works inside a transaction. */
export async function readAuction(reader: Reader, tenderId: string): Promise<AuctionView | null> {
  if (!UUID.test(tenderId)) return null;
  const [a] = await reader
    .select({
      id: auctions.id,
      tenderId: auctions.tenderId,
      lot: auctions.lot,
      currency: auctions.currency,
      heldOn: auctions.heldOn,
      status: auctions.status,
      createdByName: createdBy.name,
      closedByName: closedBy.name,
      closedAt: auctions.closedAt,
    })
    .from(auctions)
    .innerJoin(createdBy, eq(createdBy.id, auctions.createdBy))
    .leftJoin(closedBy, eq(closedBy.id, auctions.closedBy))
    .where(eq(auctions.tenderId, tenderId));
  if (!a) return null;

  const [participantRows, bidRows, fx] = await Promise.all([
    reader
      .select({ id: auctionParticipants.id, agencyId: auctionParticipants.agencyId, name: agencies.name })
      .from(auctionParticipants)
      .innerJoin(agencies, eq(agencies.id, auctionParticipants.agencyId))
      .where(eq(auctionParticipants.auctionId, a.id))
      .orderBy(asc(agencies.name)),
    reader
      .select({ participantId: auctionBids.participantId, round: auctionBids.round, amount: auctionBids.amount, note: auctionBids.note })
      .from(auctionBids)
      .where(eq(auctionBids.auctionId, a.id))
      .orderBy(asc(auctionBids.round)),
    readFxRate(reader, tenderId, a.currency, a.heldOn),
  ]);

  const bids: AuctionBidView[] = bidRows.map((b) => ({ ...b, amount: dec(b.amount) }));
  const matrix: AuctionView["matrix"] = Object.fromEntries(participantRows.map((p) => [p.id, {}]));
  for (const b of bids) (matrix[b.participantId] ??= {})[b.round] = b;
  const rounds = [...new Set(bids.map((b) => b.round))].sort((x, y) => x - y);
  const names = Object.fromEntries(participantRows.map((p) => [p.id, p.name]));
  const savings = auctionSavings(bids, { names, currency: a.currency });
  const bidsPerRound = rounds.map((r) => bids.filter((b) => b.round === r).length);

  return {
    ...a,
    currency: a.currency as Currency,
    status: a.status as AuctionStatus,
    participants: participantRows,
    rounds,
    bids,
    matrix,
    lowestPerRound: Object.fromEntries(lowestPerRound(bids)),
    savings,
    savingsEur: savings && fx ? auctionSavingsInEur(savings, fx) : null,
    fx,
    canClose: bidsPerRound.some((n) => n >= 2),
  };
}

export const getAuction = (tenderId: string): Promise<AuctionView | null> => readAuction(db, tenderId);

/** Whether the tender is a sample (D22): its auction never counts in reports or savings figures. */
export async function isSampleTender(tenderId: string): Promise<boolean> {
  if (!UUID.test(tenderId)) return false;
  const [t] = await db.select({ isSample: tenders.isSample }).from(tenders).where(eq(tenders.id, tenderId));
  return t?.isSample ?? false;
}

/** Agencies with an offer in this tender (the admitted bidders), in name order: those that can join its auction. */
export async function readAdmittedAgencies(reader: Reader, tenderId: string): Promise<{ id: string; name: string }[]> {
  if (!UUID.test(tenderId)) return [];
  const rows = await reader
    .select({ id: agencies.id, name: agencies.name })
    .from(offers)
    .innerJoin(agencies, eq(agencies.id, offers.agencyId))
    .where(eq(offers.tenderId, tenderId))
    .groupBy(agencies.id, agencies.name)
    .orderBy(asc(agencies.name));
  return rows;
}

export const getAdmittedAgencies = (tenderId: string): Promise<{ id: string; name: string }[]> => readAdmittedAgencies(db, tenderId);

/** Currencies the tender's FX table has a rate for, plus EUR, in the app's currency order: the ones an auction can use. */
export async function readAuctionCurrencies(reader: Reader, tenderId: string): Promise<Currency[]> {
  if (!UUID.test(tenderId)) return [];
  const rows = await reader.select({ currency: tenderFxRates.currency }).from(tenderFxRates).where(eq(tenderFxRates.tenderId, tenderId));
  const have = new Set(["EUR", ...rows.map((r) => r.currency)]);
  return CURRENCIES.filter((c) => have.has(c));
}

export const getAuctionCurrencies = (tenderId: string): Promise<Currency[]> => readAuctionCurrencies(db, tenderId);

/** Number of bids recorded for the tender's auction (0 when there is none). */
export async function countAuctionBids(tenderId: string): Promise<number> {
  if (!UUID.test(tenderId)) return 0;
  const [row] = await db
    .select({ n: count() })
    .from(auctionBids)
    .innerJoin(auctions, eq(auctions.id, auctionBids.auctionId))
    .where(eq(auctions.tenderId, tenderId));
  return row?.n ?? 0;
}
