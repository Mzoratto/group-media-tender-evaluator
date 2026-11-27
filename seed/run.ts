// Must stay the first import: loads .env.local and checks the target before ./seed loads src/db/index.ts.
import "./env";
import pg from "pg";
import { checkBranch, parseSeedTarget } from "./guard";
import { seedDatabase } from "./seed";

// npm run db:seed (branch "dev"), npm run db:seed:test (branch "test"), or, by the owner only,
// DB_TARGET=production npm run db:seed -- --confirm production. Connection strings are never printed.

/** Which Neon branch the connection is on (null when the database is not a Neon branch). */
async function branchOf(url: string): Promise<string | null> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ id: string | null }>("select current_setting('neon.branch_id', true) as id");
    return rows[0]?.id || null;
  } finally {
    await client.end();
  }
}

async function main(): Promise<void> {
  // ./env has loaded the env file, refused production without --confirm production, and set these.
  const target = parseSeedTarget(process.env);
  const direct = process.env.DATABASE_URL_UNPOOLED ?? "";
  // Before anything is written: the connection must be on the target's own branch.
  checkBranch(target, await branchOf(direct));
  const summary = await seedDatabase(direct);
  const counts = Object.entries(summary).map(([k, v]) => `${v} ${k}`);
  console.log(`Seeded the ${target} database: ${counts.join(", ")}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
