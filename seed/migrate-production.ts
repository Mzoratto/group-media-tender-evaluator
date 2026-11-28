import { readFile } from "node:fs/promises";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { branchName } from "@/db/branches";
import { branchOf } from "./branch";
import { checkBranch, checkRequest, seedUrls } from "./guard";

// The guarded production path for migrations (D55), run by the owner only:
//   npm run db:migrate:production -- --confirm production
// Two parts, like the seed (D26): the explicit flag, checked before any connection opens; then the Neon branch check
// (`neon.branch_id` must be the production branch) before anything is written. drizzle.config.ts knows only dev and
// test, so `npm run db:migrate` cannot reach production. Messages name branches and migrations, never URLs.

type Journal = { entries: { idx: number; when: number; tag: string }[] };

/** Applies the pending migrations to production. Throws, having written nothing, when a guard refuses. */
export async function migrateProduction(argv: readonly string[], env: Record<string, string | undefined>, log: (line: string) => void): Promise<void> {
  checkRequest("production", argv, "db:migrate:production");
  const { direct } = seedUrls("production", env);
  const branch = await branchOf(direct);
  checkBranch("production", branch);

  const folder = path.join(process.cwd(), "drizzle");
  const journal = JSON.parse(await readFile(path.join(folder, "meta", "_journal.json"), "utf8")) as Journal;
  const pool = new pg.Pool({ connectionString: direct, max: 1 });
  try {
    // drizzle's own bookkeeping table; absent before the first migration.
    const { rows } = await pool.query<{ last: string | null }>(
      "select (select max(created_at) from drizzle.__drizzle_migrations)::text as last where to_regclass('drizzle.__drizzle_migrations') is not null",
    );
    const last = rows[0]?.last ? Number(rows[0].last) : 0;
    const pending = journal.entries.filter((e) => e.when > last).map((e) => e.tag);
    log(`Connected to ${branchName(branch)}. Pending migrations: ${pending.length === 0 ? "none" : pending.join(", ")}.`);
    if (pending.length === 0) return;
    await migrate(drizzle({ client: pool }), { migrationsFolder: folder });
    log(`Applied ${pending.length} ${pending.length === 1 ? "migration" : "migrations"} to ${branchName(branch)}.`);
  } finally {
    await pool.end();
  }
}
