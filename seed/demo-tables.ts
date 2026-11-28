import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgTable } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";

// Every table the demo writes, in an order that deletes children before their parents (slice 13, D25). The reset
// empties them all and re-seeds in the same transaction. A slice that adds a table adds it here; a test compares this
// list with the schema, so a forgotten table fails the suite.

export const DEMO_TABLES_DELETE_ORDER: readonly PgTable[] = [
  schema.auditLog,
  schema.llmCalls,
  schema.fieldComments,
  schema.negotiationRevisions,
  schema.negotiationRounds,
  schema.clarificationRecipients,
  schema.clarifications,
  schema.auctionBids,
  schema.auctionParticipants,
  schema.auctions,
  schema.memoApprovals,
  schema.memoProposals,
  schema.scores,
  schema.scoreSuggestions,
  schema.reviewItems,
  schema.offerFlagSuggestions,
  schema.benchmarkRecords,
  schema.offerFields,
  schema.offerDocuments,
  schema.offers,
  schema.criteria,
  schema.checklistItems,
  schema.contracts,
  schema.tenderReferenceCpms,
  schema.tenderFxRates,
  schema.tenderChannelSplits,
  schema.tenderCountries,
  schema.tenders,
  schema.agencies,
  schema.users,
];

type Tx = Parameters<Parameters<NodePgDatabase<typeof schema>["transaction"]>[0]>[0];

/**
 * Empties every demo table inside the caller's transaction. DELETE, not TRUNCATE: TRUNCATE would lock readers out;
 * DELETE leaves them reading the previous data until the transaction commits. A visitor's save that holds a lock for
 * more than 5 s makes the reset fail (and retry once) rather than wait.
 */
export async function clearDemoData(tx: Tx): Promise<void> {
  await tx.execute(sql`set local lock_timeout = '5s'`);
  for (const table of DEMO_TABLES_DELETE_ORDER) await tx.delete(table);
}
