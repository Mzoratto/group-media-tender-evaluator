import { eq, inArray } from "drizzle-orm";
import type { db } from "@/db";
import { readCostInputs, readTenderHeader } from "@/db/queries/tenders";
import { agencies, benchmarkRecords, offerFields, offers, tenders } from "@/db/schema";
import { pointsFromField, type BenchmarkPoint } from "@/domain/benchmark";
import { offerCosts, scenarioFactor, ZERO, type OfferCosts } from "@/domain/calc";
import { FIELD_LABELS } from "@/domain/offer-fields";

type Writer = Pick<typeof db, "select" | "insert" | "delete">;

function basisLabel(p: BenchmarkPoint): string {
  if (p.metric === "commission_pct") return p.rateBasis === "effective" ? " (effective rate at expected volume)" : " (headline rate)";
  if (p.metric === "fee_pct") return p.countryCode ? " (share of media cost)" : " (group level, share of group media cost)";
  return "";
}

/**
 * Brings the group price database in line with these offers (slice 07, D37, D39). Every reviewed price field
 * feeds `quoted` records dated with the offer's received date; pending or "not stated" fields feed none;
 * sample tenders (D22) never feed it. Commission and fee records depend on the offer's media cost at the
 * expected scenario, so a change to any field of an offer rebuilds all of that offer's records. Reads in
 * the caller's transaction: call it in the same transaction as the change.
 */
export async function syncOffersToBenchmark(tx: Writer, offerIds: string[]): Promise<void> {
  if (offerIds.length === 0) return;
  const [offerRows, fieldRows] = await Promise.all([
    tx
      .select({
        id: offers.id,
        tenderId: offers.tenderId,
        countries: offers.countries,
        receivedOn: offers.receivedOn,
        agencyName: agencies.name,
        isSample: tenders.isSample,
      })
      .from(offers)
      .innerJoin(agencies, eq(agencies.id, offers.agencyId))
      .innerJoin(tenders, eq(tenders.id, offers.tenderId))
      .where(inArray(offers.id, offerIds)),
    tx
      .select({
        id: offerFields.id,
        offerId: offerFields.offerId,
        fieldKey: offerFields.fieldKey,
        countryCode: offerFields.countryCode,
        value: offerFields.value,
        reviewStatus: offerFields.reviewStatus,
      })
      .from(offerFields)
      .where(inArray(offerFields.offerId, offerIds)),
  ]);
  if (fieldRows.length > 0) {
    await tx.delete(benchmarkRecords).where(
      inArray(
        benchmarkRecords.sourceOfferFieldId,
        fieldRows.map((f) => f.id),
      ),
    );
  }

  // Each offer's cost on the reference plan at the expected scenario, from the same transaction.
  const fed = offerRows.filter((o) => !o.isSample);
  const costs = new Map<string, OfferCosts>();
  for (const tenderId of new Set(fed.map((o) => o.tenderId))) {
    const header = await readTenderHeader(tx, tenderId);
    if (!header) continue;
    const inputs = await readCostInputs(tx, header);
    for (const o of inputs.offers) {
      if (offerIds.includes(o.offerId)) costs.set(o.offerId, offerCosts(inputs.plans, inputs.fx, o.input, scenarioFactor(ZERO)));
    }
  }

  const records = fed.flatMap((offer) =>
    fieldRows
      .filter((f) => f.offerId === offer.id && f.reviewStatus !== "pending")
      .flatMap((f) =>
        pointsFromField(f, offer, costs.get(offer.id) ?? null).map((p) => ({
          metric: p.metric,
          countryCode: p.countryCode,
          channel: p.channel,
          role: p.role,
          year: p.year,
          value: p.value.toFixed(4),
          currency: p.currency,
          amount: p.amount?.toFixed(4) ?? null,
          headlinePct: p.headlinePct?.toFixed(4) ?? null,
          rateBasis: p.rateBasis,
          kind: "quoted",
          sourceLabel: `${offer.agencyName} offer: ${FIELD_LABELS[f.fieldKey] ?? f.fieldKey}${basisLabel(p)}`,
          sourceOfferFieldId: f.id,
          recordedOn: offer.receivedOn,
        })),
      ),
  );
  if (records.length > 0) await tx.insert(benchmarkRecords).values(records);
}

/** After a tender setting that moves media cost (FX rate, reference CPM): rebuild its offers' records. */
export async function syncTenderToBenchmark(tx: Writer, tenderId: string): Promise<void> {
  const rows = await tx.select({ id: offers.id }).from(offers).where(eq(offers.tenderId, tenderId));
  await syncOffersToBenchmark(
    tx,
    rows.map((r) => r.id),
  );
}
