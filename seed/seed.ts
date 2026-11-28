import { and, getTableColumns, inArray, notInArray, sql, type SQL } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgTable } from "drizzle-orm/pg-core";
import { syncOffersToBenchmark } from "@/db/benchmark-feed";
import { RetryingPool } from "@/db/retrying-pool";
import * as schema from "@/db/schema";
import { CHANNELS, dec, type Channel, type Currency } from "@/domain/calc";
import { seedClock, seedUuid } from "./ids";
import { clearCompletedSteps, completeTender } from "./complete-tender";
import { clearDemoData } from "./demo-tables";
import {
  COMPLETED_COUNTRY_PLANS,
  COMPLETED_DAYS_AGO,
  COMPLETED_FX,
  COMPLETED_TENDER_ID,
  COMPLETED_TENDER_TERMS,
  COMPLETED_TENDER_TITLE,
  completedBaselineLabel,
  completedNegotiation,
  completedScores,
} from "./data/completed-tender";
import { offerFieldId } from "./data/offers";
import { seedChecklistItems } from "./data/checklists";
import { seedContracts } from "./data/contracts";
import {
  AUCTION_AGENCIES,
  AUCTION_COUNTRY_PLANS,
  AUCTION_CRITERIA_FIXED_DAYS_AGO,
  AUCTION_FX,
  AUCTION_TENDER_ID,
  AUCTION_TENDER_TERMS,
  AUCTION_TENDER_TITLE,
  seedAuction,
} from "./data/auction";
import { seedClarifications } from "./data/clarifications";
import { seedNegotiation } from "./data/negotiation";
import { STANDARD_CRITERIA } from "@/domain/criteria-template";
import { referenceCpmSnapshot } from "@/domain/reference-cpm";
import { criterionId, seedScores } from "./data/scores";
import { loadSeedSuggestions } from "./data/suggestions";
import { seedBenchmarkRecords } from "./data/benchmarks";
import { loadSeedOffers } from "./data/saved-offers";
import {
  SAMPLE_COUNTRY_PLANS,
  SAMPLE_CRITERIA_FIXED_DAYS_AGO,
  SAMPLE_FX,
  SAMPLE_TENDER_ID,
  SAMPLE_TENDER_TERMS,
  SAMPLE_TENDER_TITLE,
} from "./data/sample-tender";
import {
  MAIN_CRITERIA_FIXED_DAYS_AGO,
  MAIN_TENDER_ID,
  mainTenderTitle,
  savingsBaselineLabel,
  SEED_COUNTRY_PLANS,
  SEED_FX,
  SEED_FX_SOURCE,
  SEED_TENDER_TERMS,
  tenderReference,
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

type Tx = Parameters<Parameters<NodePgDatabase<typeof schema>["transaction"]>[0]>[0];

type TenderSeed = {
  id: string;
  reference: string;
  title: string;
  terms: Pick<typeof schema.tenders.$inferInsert, keyof typeof SEED_TENDER_TERMS>;
  isSample: boolean;
  baselineLabel: string | null;
  plans: { code: string; currency: Currency; budget: string; split: Record<Channel, string> }[];
  fx: { currency: Currency; ratePerEur: string }[];
  /** D50: the day the tender's evaluation criteria were fixed. */
  criteriaFixedOn: string;
};

export type SeedOptions = {
  /** Empty every demo table first, in the same transaction (the demo reset, D25). */
  clear?: boolean;
  /** Runs inside the transaction after every write, before it commits (tests of the reset's isolation). */
  beforeCommit?: () => Promise<void>;
};

/**
 * Idempotent seed (D20): upserts rows by fixed ids, re-anchors dates to `now`, restores seeded rows
 * to their seed state and never touches rows it did not create, unless `clear` empties every demo table first.
 */
export async function seedDatabase(directUrl: string, now = new Date(), options: SeedOptions = {}): Promise<SeedSummary> {
  const checklist = seedChecklistItems(now);
  const contracts = seedContracts(now);
  const scores = [...seedScores(MAIN_TENDER_ID, now), ...completedScores(now)];
  const suggestions = await loadSeedSuggestions();
  const clock = seedClock(now);
  const benchmarks = seedBenchmarkRecords(clock);
  const offers = await loadSeedOffers();
  const auction = seedAuction(clock, now);
  const negotiation = seedNegotiation(clock);
  const completedRound = completedNegotiation(clock, offerFieldId);
  negotiation.rounds.push(completedRound.round);
  negotiation.revisions.push(completedRound.revision);
  const clarificationSeed = seedClarifications(clock);
  const t = schema;

  const tenderSeeds: TenderSeed[] = [
    {
      id: MAIN_TENDER_ID,
      reference: tenderReference(clock.year + 1, 1),
      title: mainTenderTitle(clock.year),
      terms: SEED_TENDER_TERMS,
      isSample: false,
      baselineLabel: savingsBaselineLabel(clock.year),
      plans: SEED_COUNTRY_PLANS,
      fx: SEED_FX,
      criteriaFixedOn: clock.daysAgo(MAIN_CRITERIA_FIXED_DAYS_AGO),
    },
    {
      id: SAMPLE_TENDER_ID,
      reference: tenderReference(clock.year + 1, 0),
      title: SAMPLE_TENDER_TITLE,
      terms: SAMPLE_TENDER_TERMS,
      isSample: true,
      baselineLabel: null,
      plans: SAMPLE_COUNTRY_PLANS,
      fx: SAMPLE_FX,
      criteriaFixedOn: clock.daysAgo(SAMPLE_CRITERIA_FIXED_DAYS_AGO),
    },
    {
      id: AUCTION_TENDER_ID,
      reference: tenderReference(clock.year + 1, 2),
      title: AUCTION_TENDER_TITLE,
      terms: AUCTION_TENDER_TERMS,
      isSample: true,
      baselineLabel: null,
      plans: AUCTION_COUNTRY_PLANS,
      fx: AUCTION_FX,
      criteriaFixedOn: clock.daysAgo(AUCTION_CRITERIA_FIXED_DAYS_AGO),
    },
    {
      id: COMPLETED_TENDER_ID,
      reference: tenderReference(clock.year + 1, 3),
      title: COMPLETED_TENDER_TITLE,
      terms: COMPLETED_TENDER_TERMS,
      isSample: false,
      baselineLabel: completedBaselineLabel(clock.year),
      plans: COMPLETED_COUNTRY_PLANS,
      fx: COMPLETED_FX,
      criteriaFixedOn: clock.daysAgo(COMPLETED_DAYS_AGO.criteriaFixed),
    },
  ];

  // Reference CPM snapshot (D3), the same rule as a tender created in the app (src/domain/reference-cpm.ts).
  // Records added later (offer fields feeding the database) never change a stored snapshot.
  const cpmRecords = benchmarks.filter((r) => r.metric === "cpm").map((r) => ({ ...r, value: dec(r.value) }));
  const referenceCpms = (tender: TenderSeed) =>
    referenceCpmSnapshot(
      cpmRecords,
      tender.plans.map((p) => p.code),
      clock.today,
    ).map((r) => ({ tenderId: tender.id, ...r, overrideCpmLocal: null }));

  async function upsertTender(tx: Tx, tender: TenderSeed): Promise<void> {
    await tx
      .insert(t.tenders)
      .values({
        id: tender.id,
        reference: tender.reference,
        title: tender.title,
        ...tender.terms,
        isSample: tender.isSample,
        savingsBaselineLabel: tender.baselineLabel,
        createdAt: now,
      })
      .onConflictDoUpdate({ target: t.tenders.id, set: excludedExcept(t.tenders, ["id"]) });
    await tx
      .insert(t.tenderCountries)
      .values(tender.plans.map((p) => ({ tenderId: tender.id, countryCode: p.code, currency: p.currency, annualBudgetLocal: p.budget })))
      .onConflictDoUpdate({
        target: [t.tenderCountries.tenderId, t.tenderCountries.countryCode],
        set: excludedExcept(t.tenderCountries, ["tenderId", "countryCode"]),
      });
    await tx
      .insert(t.tenderChannelSplits)
      .values(tender.plans.flatMap((p) => CHANNELS.map((channel) => ({ tenderId: tender.id, countryCode: p.code, channel, pct: p.split[channel] }))))
      .onConflictDoUpdate({
        target: [t.tenderChannelSplits.tenderId, t.tenderChannelSplits.countryCode, t.tenderChannelSplits.channel],
        set: excludedExcept(t.tenderChannelSplits, ["tenderId", "countryCode", "channel"]),
      });
    await tx
      .insert(t.tenderFxRates)
      .values(tender.fx.map((fx) => ({ tenderId: tender.id, ...fx, rateDate: clock.today, sourceLabel: SEED_FX_SOURCE })))
      .onConflictDoUpdate({
        target: [t.tenderFxRates.tenderId, t.tenderFxRates.currency],
        set: excludedExcept(t.tenderFxRates, ["tenderId", "currency"]),
      });
    await tx
      .insert(t.tenderReferenceCpms)
      .values(referenceCpms(tender))
      .onConflictDoUpdate({
        target: [t.tenderReferenceCpms.tenderId, t.tenderReferenceCpms.countryCode, t.tenderReferenceCpms.channel],
        set: excludedExcept(t.tenderReferenceCpms, ["tenderId", "countryCode", "channel"]),
      });
  }

  const buyer = SEED_USERS.find((u) => u.id === SEED_BUYER_ID);
  if (!buyer) throw new Error("Seed buyer missing");

  const pool = new RetryingPool({ connectionString: directUrl, max: 1 });
  const db = drizzle({ client: pool, schema });
  try {
    await db.transaction(async (tx) => {
      if (options.clear) await clearDemoData(tx);
      // The completed tender's proposal, approval and their audit rows are written again after the commit.
      await clearCompletedSteps(tx);
      await tx
        .insert(t.users)
        .values(
          SEED_USERS.map(({ id, name, title, role, canApprove, isDefault, homeCountry }) => ({ id, name, title, role, canApprove, isDefault, homeCountry })),
        )
        .onConflictDoUpdate({ target: t.users.id, set: excludedExcept(t.users, ["id"]) });

      for (const tender of tenderSeeds) await upsertTender(tx, tender);

      await tx
        .insert(t.benchmarkRecords)
        .values(benchmarks.map((b) => ({ ...b, sourceOfferFieldId: null })))
        .onConflictDoUpdate({ target: t.benchmarkRecords.id, set: excludedExcept(t.benchmarkRecords, ["id"]) });

      await tx
        .insert(t.agencies)
        .values([...offers.map((o) => o.agency), ...AUCTION_AGENCIES.map(({ id, name, scope, homeCountry }) => ({ id, name, scope, homeCountry }))])
        .onConflictDoUpdate({ target: t.agencies.id, set: excludedExcept(t.agencies, ["id"]) });

      await tx
        .insert(t.offers)
        .values(
          offers.map((o) => ({
            id: o.offer.id,
            tenderId: o.tenderId,
            agencyId: o.agency.id,
            countries: o.offer.countries,
            receivedOn: clock.daysAgo(o.offer.receivedDaysAgo),
            extractionLabel: o.offer.extractionLabel,
            fieldsModel: o.offer.fieldsModel,
            flagsModel: o.offer.flagsModel,
            flagsLabel: o.offer.flagsLabel,
            source: "seed" as const,
          })),
        )
        .onConflictDoUpdate({ target: t.offers.id, set: excludedExcept(t.offers, ["id"]) });

      await tx
        .insert(t.offerDocuments)
        .values(offers.map((o) => ({ ...o.document, offerId: o.offer.id })))
        .onConflictDoUpdate({ target: t.offerDocuments.id, set: excludedExcept(t.offerDocuments, ["id"]) });

      // A seeded offer's fields and flag suggestions are exactly the seed's: rows a previous extraction had and
      // this one does not (a recording that left a field out) go, so nothing stale stays on screen.
      const seededOfferIds = offers.map((o) => o.offer.id);
      const fieldIds = offers.flatMap((o) => o.fields.map((f) => f.id));
      await tx.delete(t.offerFields).where(and(inArray(t.offerFields.offerId, seededOfferIds), notInArray(t.offerFields.id, fieldIds)));
      const suggestionIds = offers.flatMap((o) => o.flagSuggestions.map((s) => s.id));
      await tx
        .delete(t.offerFlagSuggestions)
        .where(
          suggestionIds.length > 0
            ? and(inArray(t.offerFlagSuggestions.offerId, seededOfferIds), notInArray(t.offerFlagSuggestions.id, suggestionIds))
            : inArray(t.offerFlagSuggestions.offerId, seededOfferIds),
        );

      // D8: the buyer confirmed cost fields and verified terms the day after each offer arrived.
      const reviewedAt = (o: (typeof offers)[number]) => new Date(now.getTime() - (o.offer.receivedDaysAgo - 1) * 86_400_000);
      await tx
        .insert(t.offerFields)
        .values(
          offers.flatMap((o) =>
            o.fields.map((f) => ({
              ...f,
              offerId: o.offer.id,
              reviewedBy: f.reviewStatus === "confirmed" ? SEED_BUYER_ID : null,
              reviewedAt: f.reviewStatus === "confirmed" ? reviewedAt(o) : null,
              correctionReason: null,
            })),
          ),
        )
        .onConflictDoUpdate({ target: t.offerFields.id, set: excludedExcept(t.offerFields, ["id"]) });

      // Flag suggestions from the flags model (recordings) or the planted sample, back to pending (D20).
      const flagSuggestionRows = offers.flatMap((o) =>
        o.flagSuggestions.map((s) => ({
          id: s.id,
          tenderId: o.tenderId,
          offerId: o.offer.id,
          type: s.type,
          countryCode: s.countryCode,
          quote: s.quote,
          location: s.location,
          verification: s.verification,
          reason: s.reason,
          model: o.offer.flagsModel,
          sourceLabel: o.offer.flagsLabel ?? o.offer.extractionLabel,
          status: "pending" as const,
          decisionReason: null,
          decidedBy: null,
          decidedAt: null,
        })),
      );
      if (flagSuggestionRows.length > 0) {
        await tx
          .insert(t.offerFlagSuggestions)
          .values(flagSuggestionRows)
          .onConflictDoUpdate({ target: t.offerFlagSuggestions.id, set: excludedExcept(t.offerFlagSuggestions, ["id"]) });
      }
      // Seeded fields are back in their seed state; the price database follows them (slice 07).
      await syncOffersToBenchmark(
        tx,
        offers.map((o) => o.offer.id),
      );

      // One audit summary row per offer stands in for the individual seeded confirmations.
      await tx
        .insert(t.auditLog)
        .values(
          offers.map((o) => {
            const confirmed = o.fields.filter((f) => f.reviewStatus === "confirmed").length;
            return {
              id: seedUuid(`audit:seed-review:${o.offer.id}`),
              at: reviewedAt(o),
              userId: buyer.id,
              userName: buyer.name,
              tenderId: o.tenderId,
              entity: "offer",
              entityId: o.offer.id,
              field: "fields_confirmed",
              oldValue: null,
              newValue: confirmed,
              note: `Seed: ${confirmed} of ${o.fields.length} fields confirmed against the offer document (${o.agency.name})`,
            };
          }),
        )
        .onConflictDoUpdate({ target: t.auditLog.id, set: excludedExcept(t.auditLog, ["id"]) });

      await tx
        .insert(t.checklistItems)
        .values(checklist)
        .onConflictDoUpdate({ target: t.checklistItems.id, set: excludedExcept(t.checklistItems, ["id"]) });

      await tx
        .insert(t.contracts)
        .values(contracts)
        .onConflictDoUpdate({ target: t.contracts.id, set: excludedExcept(t.contracts, ["id"]) });

      // Slice 12: the auction on its sample tender, then clarifications before the revisions that may cite them.
      await tx.insert(t.auctions).values(auction.auction).onConflictDoUpdate({ target: t.auctions.id, set: excludedExcept(t.auctions, ["id"]) });
      await tx
        .insert(t.auctionParticipants)
        .values(auction.participants)
        .onConflictDoUpdate({ target: t.auctionParticipants.id, set: excludedExcept(t.auctionParticipants, ["id"]) });
      await tx
        .insert(t.auctionBids)
        .values(auction.bids)
        .onConflictDoUpdate({ target: t.auctionBids.id, set: excludedExcept(t.auctionBids, ["id"]) });
      if (clarificationSeed.clarifications.length > 0) {
        await tx
          .insert(t.clarifications)
          .values(clarificationSeed.clarifications)
          .onConflictDoUpdate({ target: t.clarifications.id, set: excludedExcept(t.clarifications, ["id"]) });
      }
      if (clarificationSeed.recipients.length > 0) {
        await tx
          .insert(t.clarificationRecipients)
          .values(clarificationSeed.recipients)
          .onConflictDoUpdate({
            target: [t.clarificationRecipients.clarificationId, t.clarificationRecipients.offerId],
            set: excludedExcept(t.clarificationRecipients, ["clarificationId", "offerId"]),
          });
      }
      if (negotiation.rounds.length > 0) {
        await tx
          .insert(t.negotiationRounds)
          .values(negotiation.rounds)
          .onConflictDoUpdate({ target: t.negotiationRounds.id, set: excludedExcept(t.negotiationRounds, ["id"]) });
      }
      if (negotiation.revisions.length > 0) {
        await tx
          .insert(t.negotiationRevisions)
          .values(negotiation.revisions)
          .onConflictDoUpdate({ target: t.negotiationRevisions.id, set: excludedExcept(t.negotiationRevisions, ["id"]) });
      }
      // Criteria for every tender; seeded scores and suggestions on the main tender only.
      await tx
        .insert(t.criteria)
        .values(
          tenderSeeds.flatMap((s) =>
            STANDARD_CRITERIA.map((c, sort) => ({
              id: criterionId(s.id, c.key),
              tenderId: s.id,
              name: c.name,
              description: c.description,
              kind: c.kind,
              method: c.method,
              weight: c.weight,
              sort,
              fixedOn: s.criteriaFixedOn,
            })),
          ),
        )
        .onConflictDoUpdate({ target: t.criteria.id, set: excludedExcept(t.criteria, ["id"]) });
      await tx
        .insert(t.scores)
        .values(scores)
        .onConflictDoUpdate({ target: t.scores.id, set: excludedExcept(t.scores, ["id"]) });
      // A seeded suggestion goes back to pending, so a score made from resolving it goes too.
      await tx.delete(t.scores).where(
        inArray(
          t.scores.suggestionId,
          suggestions.map((s) => s.id),
        ),
      );
      await tx
        .insert(t.scoreSuggestions)
        .values(suggestions)
        .onConflictDoUpdate({ target: t.scoreSuggestions.id, set: excludedExcept(t.scoreSuggestions, ["id"]) });
      await options.beforeCommit?.();
    });
  } finally {
    await pool.end();
  }
  // After the commit: the completed tender's confirmation, proposal and approval, through the app's mutations.
  await completeTender(clock, now);

  return {
    users: SEED_USERS.length,
    tenders: tenderSeeds.length,
    countries: tenderSeeds.reduce((n, s) => n + s.plans.length, 0),
    benchmarkRecords: benchmarks.length,
    agencies: offers.length + AUCTION_AGENCIES.length,
    offerDocuments: offers.length,
    offerFields: offers.reduce((n, o) => n + o.fields.length, 0),
    offerFlagSuggestions: offers.reduce((n, o) => n + o.flagSuggestions.length, 0),
    checklistItems: checklist.length,
    criteria: tenderSeeds.length * STANDARD_CRITERIA.length,
    scores: scores.length,
    scoreSuggestions: suggestions.length,
    contracts: contracts.length,
    auctionBids: auction.bids.length,
    clarifications: clarificationSeed.clarifications.length,
    negotiationRounds: negotiation.rounds.length,
    negotiationRevisions: negotiation.revisions.length,
  };
}
