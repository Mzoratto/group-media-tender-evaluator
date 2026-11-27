import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { RetryingPool } from "../../src/db/retrying-pool";
import { resolveDatabaseUrls } from "../../src/db/target";
import { seedDatabase } from "../../seed/seed";

/**
 * Migrates and seeds the Neon "test" branch. Used as global setup by Vitest (integration) and
 * Playwright. resolveDatabaseUrls refuses to run if the test URLs equal the dev/demo URLs.
 * Legal review items, memo approvals and proposals are visitor data the seed does not restore (D20); the test branch starts without any.
 */
export async function prepareTestDatabase(): Promise<void> {
  const urls = resolveDatabaseUrls("test");
  const pool = new RetryingPool({ connectionString: urls.direct, max: 1 });
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder: "drizzle" });
    await pool.query("delete from review_items");
    await pool.query("delete from memo_approvals");
    await pool.query("delete from memo_proposals");
  } finally {
    await pool.end();
  }
  await seedDatabase(urls.direct);
}

export default prepareTestDatabase;
