import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { RetryingPool } from "../../src/db/retrying-pool";
import { resolveDatabaseUrls } from "../../src/db/target";
import { seedDatabase } from "../../seed/seed";
import { SAMPLE_TENDER_ID } from "../../seed/data/sample-tender";
import { MAIN_TENDER_ID } from "../../seed/data/tender";

/**
 * Puts the Neon "test" branch back to the seeded state: removes the visitor data the seed does not restore
 * (D20: Legal review items, memo approvals and proposals, scores people added; tenders created through the setup
 * form and offers added through the upload page, with everything that hangs off them) and re-runs the idempotent
 * seed, which writes the seeded scores again. Every e2e file calls it before it starts, so no file depends on another
 * having run first. resolveDatabaseUrls refuses to run if the test URLs equal the dev/demo URLs.
 */
export async function resetTestDatabase(): Promise<void> {
  const urls = resolveDatabaseUrls("test");
  const pool = new RetryingPool({ connectionString: urls.direct, max: 1 });
  try {
    await pool.query("delete from review_items");
    await pool.query("delete from memo_approvals");
    await pool.query("delete from scores");
    await pool.query("delete from memo_proposals");
    await pool.query("delete from tenders where id <> all($1::uuid[])", [[MAIN_TENDER_ID, SAMPLE_TENDER_ID]]);
    await pool.query("delete from offers where source <> 'seed'");
  } finally {
    await pool.end();
  }
  await seedDatabase(urls.direct);
}

/** Runs one statement on the test branch, for e2e tests that need a state the UI cannot reach quickly. */
export async function onTestDatabase(sql: string, params: unknown[] = []): Promise<void> {
  const pool = new RetryingPool({ connectionString: resolveDatabaseUrls("test").direct, max: 1 });
  try {
    await pool.query(sql, params);
  } finally {
    await pool.end();
  }
}

/** Global setup for Vitest (integration) and Playwright: migrate the test branch, then reset it. */
export async function prepareTestDatabase(): Promise<void> {
  const urls = resolveDatabaseUrls("test");
  const pool = new RetryingPool({ connectionString: urls.direct, max: 1 });
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder: "drizzle" });
  } finally {
    await pool.end();
  }
  await resetTestDatabase();
}

export default prepareTestDatabase;
