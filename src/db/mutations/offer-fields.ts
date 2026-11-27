import { eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type Actor } from "@/db/audit";
import { syncOfferFieldsToBenchmark } from "@/db/benchmark-feed";
import { offerFields, offers } from "@/db/schema";
import { isFieldKey, parseFieldValue } from "@/domain/offer-fields";
import type { MutationResult } from "./tender-settings";

// Review of extracted fields (D19, D23). A person confirms a field as extracted, or corrects it with a
// reason. Nothing is ever approved in bulk; every change writes audit rows in the same transaction, and
// reviewed prices feed the group benchmark database (slice 07) in that transaction too.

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

export async function confirmOfferField(fieldId: string, actor: Actor): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const { field, tenderId } = await lockField(tx, fieldId);
    if (field.reviewStatus !== "pending") return { changed: false };
    if (field.verification === "unverified") {
      throw new Error("The quote for this field is not in the document. Check the document and correct the value with a reason.");
    }
    await tx.update(offerFields).set({ reviewStatus: "confirmed", reviewedBy: actor.id, reviewedAt: new Date() }).where(eq(offerFields.id, fieldId));
    await recordChanges(tx, actor, [
      { tenderId, entity: "offer_field", entityId: fieldId, field: "review_status", oldValue: field.reviewStatus, newValue: "confirmed" },
    ]);
    await syncOfferFieldsToBenchmark(tx, [fieldId]);
    return { changed: true };
  });
}

const tierMode = (value: unknown): string | null =>
  value !== null && typeof value === "object" && "mode" in value && typeof value.mode === "string" ? value.mode : null;

export async function correctOfferField(fieldId: string, correction: { value: unknown; reason: string }, actor: Actor): Promise<MutationResult> {
  const reason = correction.reason.trim();
  if (!reason) throw new Error("A correction needs a reason");
  return db.transaction(async (tx) => {
    const { field, tenderId } = await lockField(tx, fieldId);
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
    await syncOfferFieldsToBenchmark(tx, [fieldId]);
    return { changed: true };
  });
}
