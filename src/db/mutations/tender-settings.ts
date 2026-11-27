import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type Actor } from "@/db/audit";
import { syncTenderToBenchmark } from "@/db/benchmark-feed";
import { tenderFxRates, tenderReferenceCpms, tenders } from "@/db/schema";
import { dec, type Channel, type Currency } from "@/domain/calc";

export type MutationResult = { changed: boolean };

// Buyer edits to a tender's evaluation settings. Inputs are already validated and normalised
// (src/domain/edit-rules.ts). Each runs in one transaction with its audit rows.

/** Decimal-aware comparison so "0" and "0.00" count as the same value. */
const sameNumber = (a: string | null, b: string | null): boolean =>
  a === null || b === null ? a === b : dec(a).equals(dec(b));

export async function setCoordinationCost(tenderId: string, value: string, actor: Actor): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ old: tenders.coordinationCostEur })
      .from(tenders)
      .where(eq(tenders.id, tenderId))
      .for("update");
    if (!row) throw new Error("Tender not found");
    if (sameNumber(row.old, value)) return { changed: false };
    await tx.update(tenders).set({ coordinationCostEur: value }).where(eq(tenders.id, tenderId));
    await recordChanges(tx, actor, [
      { tenderId, entity: "tender", entityId: tenderId, field: "coordination_cost_eur", oldValue: row.old, newValue: value },
    ]);
    return { changed: true };
  });
}

export async function setScenarioPercentages(
  tenderId: string,
  value: { low: string; high: string },
  actor: Actor,
): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ low: tenders.scenarioLowPct, high: tenders.scenarioHighPct })
      .from(tenders)
      .where(eq(tenders.id, tenderId))
      .for("update");
    if (!row) throw new Error("Tender not found");
    const changes = [
      { field: "scenario_low_pct", oldValue: row.low, newValue: value.low },
      { field: "scenario_high_pct", oldValue: row.high, newValue: value.high },
    ].filter((c) => !sameNumber(c.oldValue, c.newValue));
    if (changes.length === 0) return { changed: false };
    await tx.update(tenders).set({ scenarioLowPct: value.low, scenarioHighPct: value.high }).where(eq(tenders.id, tenderId));
    await recordChanges(
      tx,
      actor,
      changes.map((c) => ({ tenderId, entity: "tender", entityId: tenderId, ...c })),
    );
    return { changed: true };
  });
}

export async function setFxRate(
  tenderId: string,
  currency: Currency,
  value: { rate: string; date: string; source: string },
  actor: Actor,
): Promise<MutationResult> {
  if (currency === "EUR") throw new Error("The EUR rate is always 1 and cannot be edited");
  return db.transaction(async (tx) => {
    const where = and(eq(tenderFxRates.tenderId, tenderId), eq(tenderFxRates.currency, currency));
    const [row] = await tx.select().from(tenderFxRates).where(where).for("update");
    if (!row) throw new Error(`No ${currency} rate in this tender`);
    const changes = [
      { field: "rate_per_eur", oldValue: row.ratePerEur, newValue: value.rate, changed: !sameNumber(row.ratePerEur, value.rate) },
      { field: "rate_date", oldValue: row.rateDate, newValue: value.date, changed: row.rateDate !== value.date },
      { field: "source_label", oldValue: row.sourceLabel, newValue: value.source, changed: row.sourceLabel !== value.source },
    ].filter((c) => c.changed);
    if (changes.length === 0) return { changed: false };
    await tx.update(tenderFxRates).set({ ratePerEur: value.rate, rateDate: value.date, sourceLabel: value.source }).where(where);
    await recordChanges(
      tx,
      actor,
      changes.map(({ field, oldValue, newValue }) => ({
        tenderId,
        entity: "tender_fx_rate",
        entityId: `${tenderId}:${currency}`,
        field,
        oldValue,
        newValue,
      })),
    );
    // Fee shares and effective commission rates depend on these settings (D39).
    await syncTenderToBenchmark(tx, tenderId);
    return { changed: true };
  });
}

/** D24: the tender's near-tie tolerance (%). */
export async function setNearTieTolerance(tenderId: string, value: string, actor: Actor): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ old: tenders.nearTieTolerancePct })
      .from(tenders)
      .where(eq(tenders.id, tenderId))
      .for("update");
    if (!row) throw new Error("Tender not found");
    if (sameNumber(row.old, value)) return { changed: false };
    await tx.update(tenders).set({ nearTieTolerancePct: value }).where(eq(tenders.id, tenderId));
    await recordChanges(tx, actor, [
      { tenderId, entity: "tender", entityId: tenderId, field: "near_tie_tolerance_pct", oldValue: row.old, newValue: value },
    ]);
    return { changed: true };
  });
}

/** Score near-ties: the tender's score tolerance (points). */
export async function setScoreTolerance(tenderId: string, value: string, actor: Actor): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ old: tenders.scoreTolerancePoints }).from(tenders).where(eq(tenders.id, tenderId)).for("update");
    if (!row) throw new Error("Tender not found");
    if (sameNumber(row.old, value)) return { changed: false };
    await tx.update(tenders).set({ scoreTolerancePoints: value }).where(eq(tenders.id, tenderId));
    await recordChanges(tx, actor, [
      { tenderId, entity: "tender", entityId: tenderId, field: "score_tolerance_points", oldValue: row.old, newValue: value },
    ]);
    return { changed: true };
  });
}

/** `value` null clears the override and restores the benchmark median. */
export async function setReferenceCpmOverride(
  tenderId: string,
  countryCode: string,
  channel: Channel,
  value: string | null,
  actor: Actor,
): Promise<MutationResult> {
  return db.transaction(async (tx) => {
    const where = and(
      eq(tenderReferenceCpms.tenderId, tenderId),
      eq(tenderReferenceCpms.countryCode, countryCode),
      eq(tenderReferenceCpms.channel, channel),
    );
    const [row] = await tx.select({ old: tenderReferenceCpms.overrideCpmLocal }).from(tenderReferenceCpms).where(where).for("update");
    if (!row) throw new Error(`No reference CPM for ${countryCode} ${channel}`);
    if (sameNumber(row.old, value)) return { changed: false };
    await tx.update(tenderReferenceCpms).set({ overrideCpmLocal: value }).where(where);
    await recordChanges(tx, actor, [
      {
        tenderId,
        entity: "tender_reference_cpm",
        entityId: `${tenderId}:${countryCode}:${channel}`,
        field: "override_cpm_local",
        oldValue: row.old,
        newValue: value,
      },
    ]);
    await syncTenderToBenchmark(tx, tenderId);
    return { changed: true };
  });
}
