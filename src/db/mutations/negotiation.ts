import { and, eq, max } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges } from "@/db/audit";
import { syncOffersToBenchmark } from "@/db/benchmark-feed";
import { readBidderTextContext } from "@/db/queries/bidder-text";
import { clarifications, negotiationRevisions, negotiationRounds, offerFields, offers } from "@/db/schema";
import { blockedMessage, checkBidderText } from "@/domain/bidder-text";
import { countryName } from "@/domain/countries";
import { describeFieldValue } from "@/domain/field-display";
import { parseReplyDate, parseRejectNote, parseRoundRequest, parseSource, revisionReason, type RevisionSourceKind } from "@/domain/negotiation";
import { FIELD_LABELS, isFieldKey, parseFieldValue } from "@/domain/offer-fields";
import { todayInPrague } from "@/lib/today";
import type { RoleActor } from "./compliance";
import { requireCostFieldRole } from "./offer-fields";
import type { MutationResult } from "./tender-settings";

// Negotiation rounds and revised figures (slice 12). A round records what the buyer asked one agency; a revised figure
// changes nothing until a person confirms it, and then goes into the offer field exactly as a correction does.
// Audit: entity `negotiation_round` with the round id, `negotiation_revision` with the revision id, and on
// confirmation `offer_field` with the field id.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const firstError = (errors: Record<string, string>): string => Object.values(errors)[0] ?? "The input is not valid.";

function requireProcurement(actor: RoleActor): void {
  if (actor.role !== "procurement") throw new Error("Only a user with the Procurement role can open a negotiation round.");
}

const fieldName = (f: { fieldKey: string; countryCode: string | null }): string =>
  `${FIELD_LABELS[f.fieldKey] ?? f.fieldKey} (${f.countryCode ? countryName(f.countryCode) : "whole offer"})`;

export type OpenRoundResult = { ok: true; id: string; roundNo: number } | { ok: false; blocked: string[] };

/**
 * Opens the next round for one offer. The request goes to that agency only, so it is checked for anything of another
 * bidder's (D62) in the same transaction; when something is found nothing is saved and the blocked parts come back.
 */
export async function openRound(offerId: string, input: { requestText: string; requestedOn: string }, actor: RoleActor): Promise<OpenRoundResult> {
  requireProcurement(actor);
  const parsed = parseRoundRequest(input, todayInPrague());
  if (!parsed.ok) throw new Error(firstError(parsed.errors));
  return db.transaction(async (tx) => {
    const [offer] = await tx.select({ id: offers.id, tenderId: offers.tenderId }).from(offers).where(eq(offers.id, offerId)).for("update");
    if (!offer) throw new Error("Offer not found");
    const blocked = checkBidderText(parsed.value.requestText, [offerId], await readBidderTextContext(tx, offer.tenderId));
    if (blocked.length > 0) return { ok: false, blocked: blocked.map(blockedMessage) };

    const [{ last }] = await tx.select({ last: max(negotiationRounds.roundNo) }).from(negotiationRounds).where(eq(negotiationRounds.offerId, offerId));
    const roundNo = (last ?? 0) + 1;
    const [row] = await tx
      .insert(negotiationRounds)
      .values({ tenderId: offer.tenderId, offerId, roundNo, ...parsed.value, loggedBy: actor.id })
      .returning({ id: negotiationRounds.id });
    const note = `Round ${roundNo}`;
    await recordChanges(tx, actor, [
      { tenderId: offer.tenderId, entity: "negotiation_round", entityId: row.id, field: "requested_on", oldValue: null, newValue: parsed.value.requestedOn, note },
      { tenderId: offer.tenderId, entity: "negotiation_round", entityId: row.id, field: "request_text", oldValue: null, newValue: parsed.value.requestText, note },
    ]);
    return { ok: true, id: row.id, roundNo };
  });
}

/** Records the date the agency's reply to a round arrived. */
export async function recordReply(roundId: string, receivedOn: string, actor: RoleActor): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const [round] = await tx.select().from(negotiationRounds).where(eq(negotiationRounds.id, roundId)).for("update");
    if (!round) throw new Error("Round not found");
    const date = parseReplyDate(receivedOn, round.requestedOn, todayInPrague());
    if (!date.ok) throw new Error(firstError(date.errors));
    const written = await recordChanges(tx, actor, [
      {
        tenderId: round.tenderId,
        entity: "negotiation_round",
        entityId: roundId,
        field: "reply_received_on",
        oldValue: round.replyReceivedOn,
        newValue: date.value,
        note: `Round ${round.roundNo}`,
      },
    ]);
    if (written === 0) return { changed: false };
    await tx.update(negotiationRounds).set({ replyReceivedOn: date.value }).where(eq(negotiationRounds.id, roundId));
    return { changed: true };
  });
}

/** The offer a revision belongs to, from its round or from the clarification request whose reply it comes from. */
async function originOffer(tx: Tx, origin: { roundId: string } | { clarificationId: string }): Promise<{ offerId: string; tenderId: string }> {
  if ("roundId" in origin) {
    const [round] = await tx.select().from(negotiationRounds).where(eq(negotiationRounds.id, origin.roundId));
    if (!round) throw new Error("Round not found");
    if (!round.replyReceivedOn) throw new Error(`Record the reply to round ${round.roundNo} before logging a revised figure from it.`);
    return { offerId: round.offerId, tenderId: round.tenderId };
  }
  const [c] = await tx.select().from(clarifications).where(eq(clarifications.id, origin.clarificationId));
  if (!c) throw new Error("Clarification not found");
  if (c.kind !== "request_to_bidder" || !c.offerId) throw new Error("A revised figure can only come from a request to one bidder.");
  if (!c.answeredOn) throw new Error("Record the bidder's reply to this clarification before logging a revised figure from it.");
  return { offerId: c.offerId, tenderId: c.tenderId };
}

/**
 * Logs a revised figure for one of the offer's fields, pending a person's confirmation. Nothing in the offer field
 * changes; one pending revision per field at a time.
 */
export async function logRevision(
  input: {
    origin: { roundId: string } | { clarificationId: string };
    offerFieldId: string;
    value: unknown;
    sourceKind: RevisionSourceKind;
    sourceLabel: string;
  },
  actor: RoleActor,
): Promise<{ id: string }> {
  const source = parseSource(input);
  if (!source.ok) throw new Error(firstError(source.errors));
  return db.transaction(async (tx) => {
    const { offerId, tenderId } = await originOffer(tx, input.origin);
    const [field] = await tx
      .select()
      .from(offerFields)
      .where(and(eq(offerFields.id, input.offerFieldId), eq(offerFields.offerId, offerId)))
      .for("update");
    if (!field) throw new Error("This field is not part of that offer.");
    if (!isFieldKey(field.fieldKey)) throw new Error(`Unknown field ${field.fieldKey}`);
    if (input.value === null || input.value === undefined) throw new Error("A revised figure needs a value.");
    let value: unknown;
    try {
      value = parseFieldValue(field.fieldKey, input.value);
    } catch {
      throw new Error("This value is not valid for the field.");
    }

    const [waiting] = await tx
      .select({ id: negotiationRevisions.id })
      .from(negotiationRevisions)
      .where(and(eq(negotiationRevisions.offerFieldId, field.id), eq(negotiationRevisions.status, "pending")));
    if (waiting) throw new Error(`${fieldName(field)} already has a revised figure waiting for confirmation. Confirm or reject it first.`);

    const [row] = await tx
      .insert(negotiationRevisions)
      .values({
        roundId: "roundId" in input.origin ? input.origin.roundId : null,
        clarificationId: "clarificationId" in input.origin ? input.origin.clarificationId : null,
        offerFieldId: field.id,
        oldValue: field.value,
        newValue: value,
        ...source.value,
        status: "pending",
        loggedBy: actor.id,
      })
      .returning({ id: negotiationRevisions.id });
    const note = `${fieldName(field)}: ${describeFieldValue(field.fieldKey, field.value)} → ${describeFieldValue(field.fieldKey, value)} · ${source.value.sourceLabel}`;
    await recordChanges(tx, actor, [
      { tenderId, entity: "negotiation_revision", entityId: row.id, field: "new_value", oldValue: null, newValue: value, note },
      { tenderId, entity: "negotiation_revision", entityId: row.id, field: "status", oldValue: null, newValue: "pending", note },
    ]);
    return row;
  });
}

async function lockPendingRevision(tx: Tx, id: string) {
  const [row] = await tx
    .select({ revision: negotiationRevisions, field: offerFields, tenderId: offers.tenderId, roundNo: negotiationRounds.roundNo })
    .from(negotiationRevisions)
    .innerJoin(offerFields, eq(offerFields.id, negotiationRevisions.offerFieldId))
    .innerJoin(offers, eq(offers.id, offerFields.offerId))
    .leftJoin(negotiationRounds, eq(negotiationRounds.id, negotiationRevisions.roundId))
    .where(eq(negotiationRevisions.id, id))
    .for("update", { of: [negotiationRevisions, offerFields] });
  if (!row) throw new Error("Revised figure not found");
  if (row.revision.status !== "pending") throw new Error("This revised figure has already been decided.");
  return row;
}

/**
 * Confirms a revised figure: the new value goes into the offer field as a correction with the round or
 * clarification as its reason, and every total follows. A figure that feeds the cost model needs the procurement
 * role (after PR #20), as a field correction does; other fields any role.
 */
export async function confirmRevision(id: string, actor: RoleActor): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const { revision, field, tenderId, roundNo } = await lockPendingRevision(tx, id);
    requireCostFieldRole(field.fieldKey, actor);
    const reason = revisionReason(roundNo === null ? { clarification: true } : { roundNo }, revision.sourceLabel);
    const now = new Date();
    await tx
      .update(offerFields)
      .set({ value: revision.newValue, reviewStatus: "corrected", correctionReason: reason, reviewedBy: actor.id, reviewedAt: now })
      .where(eq(offerFields.id, field.id));
    await tx
      .update(negotiationRevisions)
      .set({ status: "confirmed", oldValue: field.value, decidedBy: actor.id, decidedAt: now })
      .where(eq(negotiationRevisions.id, id));
    await recordChanges(tx, actor, [
      { tenderId, entity: "offer_field", entityId: field.id, field: "value", oldValue: field.value, newValue: revision.newValue, note: reason },
      { tenderId, entity: "offer_field", entityId: field.id, field: "review_status", oldValue: field.reviewStatus, newValue: "corrected", note: reason },
      { tenderId, entity: "negotiation_revision", entityId: id, field: "status", oldValue: "pending", newValue: "confirmed", note: reason },
    ]);
    await syncOffersToBenchmark(tx, [field.offerId]);
    return { changed: true };
  });
}

/** Rejects a revised figure with a note; the offer field is untouched. */
export async function rejectRevision(id: string, note: string, actor: RoleActor): Promise<MutationResult> {
  const parsed = parseRejectNote(note);
  if (!parsed.ok) throw new Error(firstError(parsed.errors));
  return db.transaction(async (tx) => {
    const { tenderId } = await lockPendingRevision(tx, id);
    await tx
      .update(negotiationRevisions)
      .set({ status: "rejected", decisionNote: parsed.value, decidedBy: actor.id, decidedAt: new Date() })
      .where(eq(negotiationRevisions.id, id));
    await recordChanges(tx, actor, [
      { tenderId, entity: "negotiation_revision", entityId: id, field: "status", oldValue: "pending", newValue: "rejected", note: parsed.value },
    ]);
    return { changed: true };
  });
}
