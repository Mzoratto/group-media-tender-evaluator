import type Decimal from "decimal.js";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type AuditChange } from "@/db/audit";
import { readAdmittedAgencies, readAuctionCurrencies } from "@/db/queries/auction";
import { readTenderHeader } from "@/db/queries/tenders";
import { agencies, auctionBids, auctionParticipants, auctions } from "@/db/schema";
import { dec } from "@/domain/calc";
import { parseAuctionInput, parseRoundBids, type RawAuctionInput } from "@/domain/auction";
import { todayInPrague } from "@/lib/today";
import type { RoleActor } from "./compliance";
import type { MutationResult } from "./tender-settings";

// E-auction log edits (slice 12). Only the procurement role records an auction: a demo convenience tied to the role
// switcher, not access control. A closed auction is read-only. Every change writes audit rows in the same
// transaction: entity "auction", entityId = the auction id.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Validation errors by form field name, for the page to show beside each input. */
export class AuctionInputError extends Error {
  readonly errors: Record<string, string>;
  constructor(errors: Partial<Record<string, string>>) {
    const defined = Object.fromEntries(Object.entries(errors).filter((e): e is [string, string] => e[1] !== undefined));
    super(Object.values(defined).join(" "));
    this.errors = defined;
  }
}

function requireProcurement(actor: RoleActor): void {
  if (actor.role !== "procurement") throw new Error("Only a user with the procurement role can record an e-auction.");
}

/** The auction, locked for this transaction; refused once it is closed. */
async function lockDraft(tx: Tx, auctionId: string) {
  const [a] = await tx.select().from(auctions).where(eq(auctions.id, auctionId)).for("update");
  if (!a) throw new Error("This auction no longer exists.");
  if (a.status === "closed") throw new Error("This auction is closed: it is read-only.");
  return a;
}

export async function createAuction(tenderId: string, input: RawAuctionInput, actor: RoleActor): Promise<{ id: string }> {
  requireProcurement(actor);
  return db.transaction(async (tx) => {
    const tender = await readTenderHeader(tx, tenderId);
    if (!tender) throw new Error("Tender not found.");
    const parsed = parseAuctionInput(input, await readAuctionCurrencies(tx, tenderId), todayInPrague());
    if (!parsed.ok) throw new AuctionInputError(parsed.errors);
    const [existing] = await tx.select({ id: auctions.id }).from(auctions).where(eq(auctions.tenderId, tenderId));
    if (existing) throw new Error("This tender already has an auction recorded.");
    const [row] = await tx
      .insert(auctions)
      .values({ tenderId, ...parsed.value, status: "draft", createdBy: actor.id })
      .returning({ id: auctions.id });
    const change = (field: string, newValue: string): AuditChange => ({ tenderId, entity: "auction", entityId: row.id, field, oldValue: null, newValue });
    await recordChanges(tx, actor, [
      change("lot", parsed.value.lot),
      change("currency", parsed.value.currency),
      change("held_on", parsed.value.heldOn),
      change("status", "draft"),
    ]);
    return row;
  });
}

/** Only agencies with an offer in the auction's tender (the admitted bidders) can take part. */
export async function addParticipant(auctionId: string, agencyId: string, actor: RoleActor): Promise<{ id: string }> {
  requireProcurement(actor);
  return db.transaction(async (tx) => {
    const a = await lockDraft(tx, auctionId);
    const agency = (await readAdmittedAgencies(tx, a.tenderId)).find((x) => x.id === agencyId);
    if (!agency) throw new Error("Only an agency with an offer in this tender can take part in its auction.");
    const [already] = await tx
      .select({ id: auctionParticipants.id })
      .from(auctionParticipants)
      .where(and(eq(auctionParticipants.auctionId, auctionId), eq(auctionParticipants.agencyId, agencyId)));
    if (already) throw new Error(`${agency.name} already takes part in this auction.`);
    const [row] = await tx.insert(auctionParticipants).values({ auctionId, agencyId }).returning({ id: auctionParticipants.id });
    await recordChanges(tx, actor, [{ tenderId: a.tenderId, entity: "auction", entityId: auctionId, field: "participant", oldValue: null, newValue: agency.name }]);
    return row;
  });
}

export type RoundBidInput = { participantId: string; amount: string; note?: string | null };

/**
 * Records round `round`: the next round, or the latest one again (to correct it). Round n needs round n−1. Amounts
 * > 0 with up to 2 decimals; a bid higher than the participant's previous bid needs a note. A participant with no
 * amount does not bid in this round.
 */
export async function recordRound(auctionId: string, round: number, bids: RoundBidInput[], actor: RoleActor): Promise<MutationResult> {
  requireProcurement(actor);
  if (!Number.isInteger(round) || round < 1) throw new Error("Choose a round number of 1 or more.");
  return db.transaction(async (tx) => {
    const a = await lockDraft(tx, auctionId);
    const participants = await tx
      .select({ id: auctionParticipants.id, name: agencies.name })
      .from(auctionParticipants)
      .innerJoin(agencies, eq(agencies.id, auctionParticipants.agencyId))
      .where(eq(auctionParticipants.auctionId, auctionId));
    const names = Object.fromEntries(participants.map((p) => [p.id, p.name]));
    for (const b of bids) if (!names[b.participantId]) throw new Error("A bid names a participant that is not in this auction.");
    if (new Set(bids.map((b) => b.participantId)).size !== bids.length) throw new Error("Enter one bid per participant.");

    const existing = await tx.select().from(auctionBids).where(eq(auctionBids.auctionId, auctionId));
    const latest = Math.max(0, ...existing.map((b) => b.round));
    if (round > latest + 1) throw new Error(`Record round ${latest + 1} first: round ${round} needs round ${round - 1}.`);
    if (round < latest) throw new Error(`Only the latest round, round ${latest}, can be recorded again.`);

    // Each participant's previous bid: its bid in the latest earlier round it took part in.
    const previous = new Map<string, Decimal>();
    for (const b of [...existing].filter((x) => x.round < round).sort((x, y) => x.round - y.round)) previous.set(b.participantId, dec(b.amount));
    const parsed = parseRoundBids(
      bids.map((b) => ({ participantId: b.participantId, amount: b.amount, note: b.note ?? "" })),
      previous,
      a.currency,
      names,
    );
    if (!parsed.ok) throw new AuctionInputError(parsed.errors);

    // Audited value: the amount, with the bid's note when it has one, so a changed note is audited too.
    const shown = (b: { amount: string; note: string | null } | undefined) => (b ? (b.note ? `${b.amount} (note: ${b.note})` : b.amount) : null);
    const before = new Map(existing.filter((b) => b.round === round).map((b) => [b.participantId, b]));
    const after = new Map(parsed.value.map((b) => [b.participantId, b]));
    const changes: AuditChange[] = participants.map((p) => ({
      tenderId: a.tenderId,
      entity: "auction",
      entityId: auctionId,
      field: "bid",
      oldValue: shown(before.get(p.id)),
      newValue: shown(after.get(p.id)),
      note: `round ${round}, ${p.name}`,
    }));
    if ((await recordChanges(tx, actor, changes)) === 0) return { changed: false };
    await tx.delete(auctionBids).where(and(eq(auctionBids.auctionId, auctionId), eq(auctionBids.round, round)));
    await tx.insert(auctionBids).values(parsed.value.map((b) => ({ auctionId, participantId: b.participantId, round, amount: b.amount, note: b.note })));
    return { changed: true };
  });
}

/** Needs at least one round with bids from two or more participants. A closed auction is read-only. */
export async function closeAuction(auctionId: string, actor: RoleActor): Promise<MutationResult> {
  requireProcurement(actor);
  return db.transaction(async (tx) => {
    const a = await lockDraft(tx, auctionId);
    const bids = await tx.select({ round: auctionBids.round }).from(auctionBids).where(eq(auctionBids.auctionId, auctionId));
    const perRound = new Map<number, number>();
    for (const b of bids) perRound.set(b.round, (perRound.get(b.round) ?? 0) + 1);
    if (![...perRound.values()].some((n) => n >= 2)) {
      throw new Error("To close the auction, record at least one round with bids from two or more participants.");
    }
    await tx.update(auctions).set({ status: "closed", closedBy: actor.id, closedAt: new Date() }).where(eq(auctions.id, auctionId));
    await recordChanges(tx, actor, [{ tenderId: a.tenderId, entity: "auction", entityId: auctionId, field: "status", oldValue: a.status, newValue: "closed" }]);
    return { changed: true };
  });
}
