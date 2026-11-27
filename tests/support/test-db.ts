import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { RetryingPool } from "../../src/db/retrying-pool";
import { resolveDatabaseUrls } from "../../src/db/target";
import { seedDatabase } from "../../seed/seed";

/**
 * Puts the Neon "test" branch back to the seeded state: removes the visitor data the seed does not restore
 * (D20: Legal review items, memo approvals and proposals) and re-runs the idempotent seed. Every e2e file
 * calls it before it starts, so no file depends on another having run first.
 * resolveDatabaseUrls refuses to run if the test URLs equal the dev/demo URLs.
 */
export async function resetTestDatabase(): Promise<void> {
  const urls = resolveDatabaseUrls("test");
  const pool = new RetryingPool({ connectionString: urls.direct, max: 1 });
  try {
    await pool.query("delete from review_items");
    await pool.query("delete from memo_approvals");
    await pool.query("delete from memo_proposals");
  } finally {
    await pool.end();
  }
  await seedDatabase(urls.direct);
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
