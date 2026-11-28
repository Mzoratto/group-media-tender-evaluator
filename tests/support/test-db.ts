import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { RetryingPool } from "../../src/db/retrying-pool";
import { loadEnvLocal, resolveDatabaseUrls } from "../../src/db/target";

/**
 * Puts the Neon "test" branch back to the seeded state with the demo reset (D25): every demo table emptied and
 * re-seeded in one transaction, so visitor data of any kind (scores, Legal reviews, memo approvals, tenders made with
 * the setup form, uploaded offers) is gone. Every e2e file calls it before it starts, so no file depends on another
 * having run first. resolveDatabaseUrls refuses to run if the test URLs equal the dev/demo URLs.
 */
export async function resetTestDatabase(): Promise<void> {
  // The seed loads src/db/index.ts, which reads DATABASE_URL when it loads; global setup runs before any test
  // environment is applied. As the scripts do: .env.local into process.env first (values already set win), then import.
  // The seed writes the completed tender's approval through the app's connection (seed/complete-tender.ts), so that
  // connection must open on the test branch too: DATABASE_URL points there while src/db loads, then goes back, as
  // resolveDatabaseUrls refuses identical dev and test URLs.
  loadEnvLocal();
  const urls = resolveDatabaseUrls("test");
  const devUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  try {
    await import("../../src/db");
  } finally {
    process.env.DATABASE_URL = devUrl;
  }
  const { resetDemo } = await import("../../seed/reset");
  await resetDemo(urls.direct);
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
