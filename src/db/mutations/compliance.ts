import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type Actor } from "@/db/audit";
import { getOfferComparison } from "@/db/queries/offers";
import { getTenderHeader } from "@/db/queries/tenders";
import { checklistItems, reviewItems } from "@/db/schema";
import { countryName } from "@/domain/countries";
import { TOPIC_LABELS } from "@/domain/compliance-copy";
import { parseChecklistText, parseReviewNote } from "@/domain/edit-rules";
import { computeFlags } from "@/domain/flags";
import { checklistSnapshot, flagKey, flagSnapshot } from "@/db/queries/compliance";
import { sameSnapshot, type Snapshot } from "@/domain/review-snapshot";
import type { MutationResult } from "./tender-settings";

// Legal review statuses and country checklists (slice 04). "Reviewed by Legal" and checklist edits need
// the Legal role; that is a demo convenience tied to the role switcher, not access control.

export type RoleActor = Actor & { role: string };
export type ReviewStatus = "needs_legal_review" | "reviewed_by_legal";

function requireLegal(actor: RoleActor): void {
  if (actor.role !== "legal") throw new Error("Only a user with the Legal role can do this.");
}

export async function setReviewStatus(
  input: { tenderId: string; offerId: string; subjectType: "flag" | "checklist_item"; subjectKey: string; status: ReviewStatus; note: string | null },
  actor: RoleActor,
): Promise<MutationResult> {
  if (input.status === "reviewed_by_legal") requireLegal(actor);
  const note = parseReviewNote(input.note ?? "");
  if (!note.ok) throw new Error(note.error);

  const tender = await getTenderHeader(input.tenderId);
  const offer = (await getOfferComparison(input.tenderId)).find((o) => o.offerId === input.offerId);
  if (!tender || !offer) throw new Error("Offer not found in this tender");
  // The fact under review is stored with the status, so a later change makes the review outdated.
  let snapshot: Snapshot;
  if (input.subjectType === "flag") {
    const flag = computeFlags(offer.fields, tender).find((f) => flagKey(f) === input.subjectKey);
    if (!flag) throw new Error("This is not a flag of this offer.");
    snapshot = flagSnapshot(offer, flag);
  } else {
    const [item] = await db.select().from(checklistItems).where(eq(checklistItems.id, input.subjectKey));
    if (!item || item.archived || !offer.countries.includes(item.countryCode)) throw new Error("This checklist item does not apply to this offer.");
    snapshot = checklistSnapshot(item);
  }

  return db.transaction(async (tx) => {
    const where = and(
      eq(reviewItems.offerId, input.offerId),
      eq(reviewItems.subjectType, input.subjectType),
      eq(reviewItems.subjectKey, input.subjectKey),
    );
    const [existing] = await tx.select().from(reviewItems).where(where).for("update");
    const sameFact = existing ? sameSnapshot({ value: existing.reviewedValue ?? null, quote: existing.reviewedQuote }, snapshot) : false;
    if (existing && existing.status === input.status && existing.note === note.value && sameFact) return { changed: false };
    const row = {
      status: input.status,
      note: note.value,
      reviewedValue: snapshot.value,
      reviewedQuote: snapshot.quote,
      updatedBy: actor.id,
      updatedAt: new Date(),
    };
    if (existing) await tx.update(reviewItems).set(row).where(where);
    else await tx.insert(reviewItems).values({ tenderId: input.tenderId, offerId: input.offerId, subjectType: input.subjectType, subjectKey: input.subjectKey, ...row });
    await recordChanges(tx, actor, [
      {
        tenderId: input.tenderId,
        entity: "review_item",
        entityId: `${input.offerId}:${input.subjectType}:${input.subjectKey}`,
        field: "status",
        oldValue: existing?.status ?? null,
        newValue: input.status,
        note: note.value ?? undefined,
      },
    ]);
    return { changed: true };
  });
}

const itemNote = (item: { countryCode: string; topic: string }): string =>
  `${countryName(item.countryCode)} · ${TOPIC_LABELS[item.topic as keyof typeof TOPIC_LABELS] ?? item.topic}`;

export async function addChecklistItem(
  input: { countryCode: string; topic: "gambling_advertising" | "sponsorship"; text: string },
  actor: RoleActor,
): Promise<{ id: string }> {
  requireLegal(actor);
  const parsed = parseChecklistText(input.text);
  if (!parsed.ok) throw new Error(parsed.error);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(checklistItems)
      .values({ countryCode: input.countryCode, topic: input.topic, ...parsed.value, updatedBy: actor.id })
      .returning({ id: checklistItems.id });
    await recordChanges(tx, actor, [
      { tenderId: null, entity: "checklist_item", entityId: row.id, field: "text", oldValue: null, newValue: parsed.value.text, note: itemNote(input) },
    ]);
    return row;
  });
}

export async function editChecklistItem(id: string, text: string, actor: RoleActor): Promise<MutationResult> {
  requireLegal(actor);
  const parsed = parseChecklistText(text);
  if (!parsed.ok) throw new Error(parsed.error);
  return db.transaction(async (tx) => {
    const [item] = await tx.select().from(checklistItems).where(eq(checklistItems.id, id)).for("update");
    if (!item) throw new Error("Checklist item not found");
    if (item.text === parsed.value.text) return { changed: false };
    await tx.update(checklistItems).set({ ...parsed.value, updatedBy: actor.id, updatedAt: new Date() }).where(eq(checklistItems.id, id));
    await recordChanges(tx, actor, [
      { tenderId: null, entity: "checklist_item", entityId: id, field: "text", oldValue: item.text, newValue: parsed.value.text, note: itemNote(item) },
    ]);
    return { changed: true };
  });
}

export async function setChecklistArchived(id: string, archived: boolean, actor: RoleActor): Promise<MutationResult> {
  requireLegal(actor);
  return db.transaction(async (tx) => {
    const [item] = await tx.select().from(checklistItems).where(eq(checklistItems.id, id)).for("update");
    if (!item) throw new Error("Checklist item not found");
    if (item.archived === archived) return { changed: false };
    await tx.update(checklistItems).set({ archived, updatedBy: actor.id, updatedAt: new Date() }).where(eq(checklistItems.id, id));
    await recordChanges(tx, actor, [
      { tenderId: null, entity: "checklist_item", entityId: id, field: "archived", oldValue: item.archived, newValue: archived, note: itemNote(item) },
    ]);
    return { changed: true };
  });
}
