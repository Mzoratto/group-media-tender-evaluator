import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges } from "@/db/audit";
import { readBidderTextContext } from "@/db/queries/bidder-text";
import { agencies, clarificationRecipients, clarifications, offerFields, offers } from "@/db/schema";
import { blockedMessage, checkBidderText } from "@/domain/bidder-text";
import { answerBlocker, createBlocker, fieldSubject, KIND_LABELS, TOPIC_LABELS, type AnswerInput, type ClarificationInput } from "@/domain/clarifications";
import type { RoleActor } from "./compliance";

// The clarifications log (slice 12). Procurement logs entries; Legal answers legal topics, procurement the others
// (role switcher, not access control). Text sent to bidders passes the bidder-text check (D62) inside the saving
// transaction: a request to one bidder may hold only that bidder's data; an answer to a bidder question goes to every
// bidder, so it may hold nobody's. Audit: entity "clarification", entityId = the clarification's id.

/** Refused text: one message per blocked part. Nothing was saved. */
export class BidderTextBlockedError extends Error {
  constructor(readonly parts: string[]) {
    super(`Not saved: the text contains another bidder's data. ${parts.join(" ")}`);
    this.name = "BidderTextBlockedError";
  }
}

export async function addClarification(input: ClarificationInput & { tenderId: string }, actor: RoleActor): Promise<{ id: string }> {
  const blocker = createBlocker(actor.role);
  if (blocker) throw new Error(blocker);
  if (input.kind === "request_to_bidder" && !input.offerId) throw new Error("Choose the bidder to ask.");
  return db.transaction(async (tx) => {
    let agencyName: string | null = null;
    if (input.offerId) {
      const [offer] = await tx
        .select({ agencyName: agencies.name })
        .from(offers)
        .innerJoin(agencies, eq(agencies.id, offers.agencyId))
        .where(and(eq(offers.id, input.offerId), eq(offers.tenderId, input.tenderId)));
      if (!offer) throw new Error("This bidder has no offer in this tender.");
      agencyName = offer.agencyName;
    }
    if (input.fieldKey && input.offerId) {
      const [field] = await tx
        .select({ id: offerFields.id })
        .from(offerFields)
        .where(
          and(
            eq(offerFields.offerId, input.offerId),
            eq(offerFields.fieldKey, input.fieldKey),
            input.countryCode ? eq(offerFields.countryCode, input.countryCode) : isNull(offerFields.countryCode),
          ),
        );
      if (!field) throw new Error("This field is not in the bidder's offer.");
    }
    if (input.kind === "request_to_bidder" && input.offerId) {
      const blocked = checkBidderText(input.question, [input.offerId], await readBidderTextContext(tx, input.tenderId));
      if (blocked.length > 0) throw new BidderTextBlockedError(blocked.map(blockedMessage));
    }
    const [row] = await tx
      .insert(clarifications)
      .values({
        tenderId: input.tenderId,
        kind: input.kind,
        offerId: input.offerId,
        topic: input.topic,
        question: input.question,
        askedOn: input.askedOn,
        fieldKey: input.fieldKey,
        countryCode: input.fieldKey ? input.countryCode : null,
        createdBy: actor.id,
      })
      .returning({ id: clarifications.id });
    // A request goes to that bidder only, on the day it was sent.
    if (input.kind === "request_to_bidder" && input.offerId) {
      await tx.insert(clarificationRecipients).values({ clarificationId: row.id, offerId: input.offerId, sentOn: input.askedOn });
    }
    const what =
      input.kind === "request_to_bidder"
        ? `${KIND_LABELS[input.kind]}: ${agencyName}${input.fieldKey ? `, ${fieldSubject(input.fieldKey, input.countryCode)}` : ""}`
        : KIND_LABELS[input.kind];
    const note = TOPIC_LABELS[input.topic];
    await recordChanges(tx, actor, [
      { tenderId: input.tenderId, entity: "clarification", entityId: row.id, field: "created", oldValue: null, newValue: what, note },
      { tenderId: input.tenderId, entity: "clarification", entityId: row.id, field: "question", oldValue: null, newValue: input.question, note },
    ]);
    return row;
  });
}

/**
 * Records the answer to a bidder question (sent to every bidder in the tender on the answer date) or the bidder's
 * reply to a request. A reply's figure is not applied here: it is logged as a revision on the negotiation page.
 */
export async function recordAnswer(input: AnswerInput & { clarificationId: string }, actor: RoleActor): Promise<{ recipients: number }> {
  return db.transaction(async (tx) => {
    const [c] = await tx.select().from(clarifications).where(eq(clarifications.id, input.clarificationId)).for("update");
    if (!c) throw new Error("Clarification not found.");
    const blocker = answerBlocker(c.topic, actor.role);
    if (blocker) throw new Error(blocker);
    if (c.answer !== null) throw new Error("This entry already has an answer; nothing was saved.");
    if (input.answeredOn < c.askedOn) throw new Error("The answer cannot be dated before the question.");

    let recipients = 1;
    if (c.kind === "bidder_question") {
      const blocked = checkBidderText(input.answer, [], await readBidderTextContext(tx, c.tenderId));
      if (blocked.length > 0) throw new BidderTextBlockedError(blocked.map(blockedMessage));
      // Every admitted bidder: every offer in the tender now (nothing is excluded automatically, D51).
      const all = await tx.select({ id: offers.id }).from(offers).where(eq(offers.tenderId, c.tenderId));
      if (all.length > 0) {
        await tx.insert(clarificationRecipients).values(all.map((o) => ({ clarificationId: c.id, offerId: o.id, sentOn: input.answeredOn })));
      }
      recipients = all.length;
    }
    await tx.update(clarifications).set({ answer: input.answer, answeredBy: actor.id, answeredOn: input.answeredOn }).where(eq(clarifications.id, c.id));
    await recordChanges(tx, actor, [
      {
        tenderId: c.tenderId,
        entity: "clarification",
        entityId: c.id,
        field: "answer",
        oldValue: null,
        newValue: input.answer,
        note: c.kind === "bidder_question" ? `Sent to all ${recipients} bidders on ${input.answeredOn}` : `Reply received on ${input.answeredOn}`,
      },
    ]);
    return { recipients };
  });
}
