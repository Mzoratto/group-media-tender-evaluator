import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { RetryingPool } from "../../src/db/retrying-pool";
import { resolveDatabaseUrls } from "../../src/db/target";
import { resetDemo } from "../../seed/reset";

/**
 * Puts the Neon "test" branch back to the seeded state with the demo reset (D25): every demo table emptied and
 * re-seeded in one transaction, so visitor data of any kind (scores, Legal reviews, memo approvals, tenders made with
 * the setup form, uploaded offers) is gone. Every e2e file calls it before it starts, so no file depends on another
 * having run first. resolveDatabaseUrls refuses to run if the test URLs equal the dev/demo URLs.
 */
export async function resetTestDatabase(): Promise<void> {
  await resetDemo(resolveDatabaseUrls("test").direct);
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
