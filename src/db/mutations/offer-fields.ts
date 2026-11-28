import { eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges } from "@/db/audit";
import { syncOffersToBenchmark } from "@/db/benchmark-feed";
import { fieldComments, offerFields, offers } from "@/db/schema";
import { COST_FIELD_LOCK_REASON, feedsCostModel, isFieldKey, parseFieldValue } from "@/domain/offer-fields";
import type { RoleActor } from "./compliance";
import type { MutationResult } from "./tender-settings";

// Review of extracted fields (D19, D23). A person confirms a field as extracted, or corrects it with a
// reason. Nothing is ever approved in bulk; every change writes audit rows in the same transaction, and
// reviewed prices feed the group benchmark database (slice 07) in that transaction too. Figures that feed the cost
// model are confirmed or corrected by the procurement role only (after PR #20); anyone may comment for procurement.

/** Refuses a non-procurement actor on a field the cost model reads. Checked inside the locking transaction. */
export function requireCostFieldRole(fieldKey: string, actor: RoleActor): void {
  if (feedsCostModel(fieldKey) && actor.role !== "procurement") throw new Error(COST_FIELD_LOCK_REASON);
}

async function lockField(tx: Pick<typeof db, "select">, fieldId: string) {
  const [row] = await tx
    .select({ field: offerFields, tenderId: offers.tenderId })
    .from(offerFields)
    .innerJoin(offers, eq(offers.id, offerFields.offerId))
    .where(eq(offerFields.id, fieldId))
    .for("update", { of: offerFields });
  if (!row) throw new Error("Field not found");
  return row;
}

export async function confirmOfferField(fieldId: string, actor: RoleActor): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const { field, tenderId } = await lockField(tx, fieldId);
    requireCostFieldRole(field.fieldKey, actor);
    if (field.reviewStatus !== "pending") return { changed: false };
    if (field.verification === "unverified") {
      throw new Error("The quote for this field is not in the document. Check the document and correct the value with a reason.");
    }
    await tx.update(offerFields).set({ reviewStatus: "confirmed", reviewedBy: actor.id, reviewedAt: new Date() }).where(eq(offerFields.id, fieldId));
    await recordChanges(tx, actor, [
      { tenderId, entity: "offer_field", entityId: fieldId, field: "review_status", oldValue: field.reviewStatus, newValue: "confirmed" },
    ]);
    await syncOffersToBenchmark(tx, [field.offerId]);
    return { changed: true };
  });
}

const tierMode = (value: unknown): string | null =>
  value !== null && typeof value === "object" && "mode" in value && typeof value.mode === "string" ? value.mode : null;

export async function correctOfferField(fieldId: string, correction: { value: unknown; reason: string }, actor: RoleActor): Promise<MutationResult> {
  const reason = correction.reason.trim();
  if (!reason) throw new Error("A correction needs a reason");
  return db.transaction(async (tx) => {
    const { field, tenderId } = await lockField(tx, fieldId);
    requireCostFieldRole(field.fieldKey, actor);
    if (!isFieldKey(field.fieldKey)) throw new Error(`Unknown field ${field.fieldKey}`);
    const value = correction.value === null ? null : parseFieldValue(field.fieldKey, correction.value);

    const choseTierMode = field.fieldKey === "commission" && tierMode(field.value) === "not_stated" && tierMode(value) !== "not_stated" && value !== null;
    const note = choseTierMode ? `buyer_chose_tier_mode: ${reason}` : reason;
    const written = await recordChanges(tx, actor, [
      { tenderId, entity: "offer_field", entityId: fieldId, field: "value", oldValue: field.value, newValue: value, note },
      { tenderId, entity: "offer_field", entityId: fieldId, field: "review_status", oldValue: field.reviewStatus, newValue: "corrected", note: reason },
    ]);
    if (written === 0) return { changed: false };
    await tx
      .update(offerFields)
      .set({ value, reviewStatus: "corrected", correctionReason: reason, reviewedBy: actor.id, reviewedAt: new Date() })
      .where(eq(offerFields.id, fieldId));
    await syncOffersToBenchmark(tx, [field.offerId]);
    return { changed: true };
  });
}

/** A comment for procurement on a field (any role). Changes no value; audited on the field. */
export async function addFieldComment(fieldId: string, text: string, actor: RoleActor): Promise<void> {
  const trimmed = text.trim().replace(/\s+/g, " ");
  if (trimmed.length < 3 || trimmed.length > 1000) throw new Error("Write a comment of 3 to 1000 characters.");
  await db.transaction(async (tx) => {
    const { tenderId } = await lockField(tx, fieldId);
    await tx.insert(fieldComments).values({ offerFieldId: fieldId, authorId: actor.id, text: trimmed });
    await recordChanges(tx, actor, [{ tenderId, entity: "offer_field", entityId: fieldId, field: "comment", oldValue: null, newValue: trimmed }]);
  });
}
