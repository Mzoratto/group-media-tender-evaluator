import { getTableColumns, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PgTable } from "drizzle-orm/pg-core";
import { RetryingPool } from "@/db/retrying-pool";
import { CHANNELS, dec, latestYearSample, median } from "@/domain/calc";
import { isFieldKey, parseFieldValue } from "@/domain/offer-fields";
import * as schema from "@/db/schema";
import { seedClock } from "./ids";
import { seedBenchmarkRecords } from "./data/benchmarks";
import { agencyId, offerId, SEED_AGENCIES, seedOfferFields } from "./data/offers";
import {
  MAIN_TENDER_ID,
  mainTenderTitle,
  savingsBaselineLabel,
  SEED_COUNTRY_PLANS,
  SEED_FX,
  SEED_FX_SOURCE,
  SEED_TENDER_TERMS,
} from "./data/tender";
import { SEED_BUYER_ID, SEED_USERS } from "./data/users";

export type SeedSummary = Record<string, number>;

/** `set` clause for an upsert: every column except the conflict keys takes the incoming value. */
function excludedExcept(table: PgTable, keys: string[]): Record<string, SQL> {
  return Object.fromEntries(
    Object.entries(getTableColumns(table))
      .filter(([key]) => !keys.includes(key))
      .map(([key, column]) => [key, sql.raw(`excluded."${column.name}"`)]),
  );
}

/**
 * Idempotent seed (D20): upserts rows by fixed ids, re-anchors dates to `now`, restores seeded rows
 * to their seed state and never touches rows it did not create.
 */
export async function seedDatabase(directUrl: string, now = new Date()): Promise<SeedSummary> {
  const clock = seedClock(now);
  const pool = new RetryingPool({ connectionString: directUrl, max: 1 });
  const db = drizzle({ client: pool, schema });
  const t = schema;

  const benchmarks = seedBenchmarkRecords(clock);
  const fields = seedOfferFields().map((f) => {
    if (!isFieldKey(f.fieldKey)) throw new Error(`Unknown seed field key ${f.fieldKey}`);
    parseFieldValue(f.fieldKey, f.value);
    return f;
  });

  // Reference CPM snapshot (D3): latest-year median of records dated before the tender's creation.
  const before = benchmarks.filter((r) => r.recordedOn < clock.today);
  const referenceCpms = SEED_COUNTRY_PLANS.flatMap((plan) =>
    CHANNELS.map((channel) => {
      const sample = latestYearSample(
        before.filter((r) => r.countryCode === plan.code && r.channel === channel).map((r) => ({ year: r.year, value: dec(r.value) })),
      );
      return {
        tenderId: MAIN_TENDER_ID,
        countryCode: plan.code,
        channel,
        cpmLocal: sample ? median(sample.values).toFixed(4) : null,
        sourceYear: sample?.year ?? null,
        sampleSize: sample?.values.length ?? 0,
        overrideCpmLocal: null,
      };
    }),
  );

  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(t.users)
        .values(SEED_USERS.map(({ id, name, title, role, canApprove, isDefault }) => ({ id, name, title, role, canApprove, isDefault })))
        .onConflictDoUpdate({ target: t.users.id, set: excludedExcept(t.users, ["id"]) });

      await tx
        .insert(t.tenders)
        .values({
          id: MAIN_TENDER_ID,
          title: mainTenderTitle(clock.year),
          ...SEED_TENDER_TERMS,
          isSample: false,
          savingsBaselineLabel: savingsBaselineLabel(clock.year),
          createdAt: now,
        })
        .onConflictDoUpdate({ target: t.tenders.id, set: excludedExcept(t.tenders, ["id"]) });

      await tx
        .insert(t.tenderCountries)
        .values(SEED_COUNTRY_PLANS.map((p) => ({ tenderId: MAIN_TENDER_ID, countryCode: p.code, currency: p.currency, annualBudgetLocal: p.budget })))
        .onConflictDoUpdate({
          target: [t.tenderCountries.tenderId, t.tenderCountries.countryCode],
          set: excludedExcept(t.tenderCountries, ["tenderId", "countryCode"]),
        });

      await tx
        .insert(t.tenderChannelSplits)
        .values(
          SEED_COUNTRY_PLANS.flatMap((p) =>
            CHANNELS.map((channel) => ({ tenderId: MAIN_TENDER_ID, countryCode: p.code, channel, pct: p.split[channel] })),
          ),
        )
        .onConflictDoUpdate({
          target: [t.tenderChannelSplits.tenderId, t.tenderChannelSplits.countryCode, t.tenderChannelSplits.channel],
          set: excludedExcept(t.tenderChannelSplits, ["tenderId", "countryCode", "channel"]),
        });

      await tx
        .insert(t.tenderFxRates)
        .values(SEED_FX.map((fx) => ({ tenderId: MAIN_TENDER_ID, ...fx, rateDate: clock.today, sourceLabel: SEED_FX_SOURCE })))
        .onConflictDoUpdate({
          target: [t.tenderFxRates.tenderId, t.tenderFxRates.currency],
          set: excludedExcept(t.tenderFxRates, ["tenderId", "currency"]),
        });

      await tx
        .insert(t.benchmarkRecords)
        .values(benchmarks.map((b) => ({ ...b, sourceOfferFieldId: null })))
        .onConflictDoUpdate({ target: t.benchmarkRecords.id, set: excludedExcept(t.benchmarkRecords, ["id"]) });

      await tx
        .insert(t.tenderReferenceCpms)
        .values(referenceCpms)
        .onConflictDoUpdate({
          target: [t.tenderReferenceCpms.tenderId, t.tenderReferenceCpms.countryCode, t.tenderReferenceCpms.channel],
          set: excludedExcept(t.tenderReferenceCpms, ["tenderId", "countryCode", "channel"]),
        });

      await tx
        .insert(t.agencies)
        .values(SEED_AGENCIES.map((a) => ({ id: agencyId(a.key), name: a.name, scope: a.scope, homeCountry: a.homeCountry })))
        .onConflictDoUpdate({ target: t.agencies.id, set: excludedExcept(t.agencies, ["id"]) });

      await tx
        .insert(t.offers)
        .values(
          SEED_AGENCIES.map((a) => ({
            id: offerId(a.key),
            tenderId: MAIN_TENDER_ID,
            agencyId: agencyId(a.key),
            countries: a.countries,
            receivedOn: clock.daysAgo(a.receivedDaysAgo),
            extractionLabel: "saved (hand-prepared)",
          })),
        )
        .onConflictDoUpdate({ target: t.offers.id, set: excludedExcept(t.offers, ["id"]) });

      // D8: cost fields are confirmed by the buyer.
      await tx
        .insert(t.offerFields)
        .values(
          fields.map((f) => ({
            ...f,
            reviewStatus: "confirmed",
            reviewedBy: SEED_BUYER_ID,
            reviewedAt: now,
          })),
        )
        .onConflictDoUpdate({ target: t.offerFields.id, set: excludedExcept(t.offerFields, ["id"]) });
    });
  } finally {
    await pool.end();
  }

  return {
    users: SEED_USERS.length,
    tenders: 1,
    countries: SEED_COUNTRY_PLANS.length,
    benchmarkRecords: benchmarks.length,
    agencies: SEED_AGENCIES.length,
    offerFields: fields.length,
  };
}
