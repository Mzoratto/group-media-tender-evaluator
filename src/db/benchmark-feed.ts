import { inArray, eq } from "drizzle-orm";
import type { db } from "@/db";
import { agencies, benchmarkRecords, offerFields, offers, tenders } from "@/db/schema";
import { pointsFromField } from "@/domain/benchmark";
import { FIELD_LABELS } from "@/domain/offer-fields";

type Writer = Pick<typeof db, "select" | "insert" | "delete">;

/**
 * Brings the group price database in line with offer fields (slice 07): a confirmed or corrected field
 * feeds `quoted` records dated with the offer's received date; a pending or not-stated field feeds none.
 * Sample tenders (D22) never feed it. Call in the same transaction as the review change.
 */
export async function syncOfferFieldsToBenchmark(tx: Writer, fieldIds: string[]): Promise<void> {
  if (fieldIds.length === 0) return;
  const rows = await tx
    .select({
      id: offerFields.id,
      fieldKey: offerFields.fieldKey,
      countryCode: offerFields.countryCode,
      value: offerFields.value,
      reviewStatus: offerFields.reviewStatus,
      countries: offers.countries,
      receivedOn: offers.receivedOn,
      agencyName: agencies.name,
      isSample: tenders.isSample,
    })
    .from(offerFields)
    .innerJoin(offers, eq(offers.id, offerFields.offerId))
    .innerJoin(agencies, eq(agencies.id, offers.agencyId))
    .innerJoin(tenders, eq(tenders.id, offers.tenderId))
    .where(inArray(offerFields.id, fieldIds));

  await tx.delete(benchmarkRecords).where(inArray(benchmarkRecords.sourceOfferFieldId, fieldIds));
  const records = rows
    .filter((r) => !r.isSample && r.reviewStatus !== "pending")
    .flatMap((r) =>
      pointsFromField(r, r).map((p) => ({
        metric: p.metric,
        countryCode: p.countryCode,
        channel: p.channel,
        role: p.role,
        year: p.year,
        value: p.value.toFixed(4),
        currency: p.currency,
        kind: "quoted",
        sourceLabel: `${r.agencyName} offer: ${FIELD_LABELS[r.fieldKey] ?? r.fieldKey}${p.basis ? ` (${p.basis})` : ""}`,
        sourceOfferFieldId: r.id,
        recordedOn: r.receivedOn,
      })),
    );
  if (records.length > 0) await tx.insert(benchmarkRecords).values(records);
}
