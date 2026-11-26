import { parseEnv } from "@neon/env";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import neonConfig from "../../neon";

// App traffic uses the pooled DATABASE_URL (PgBouncer, "-pooler" host).
// Migrations must use DATABASE_URL_UNPOOLED; that is wired with the schema in slice 1.
const { postgres } = parseEnv(neonConfig, ["DATABASE_URL"]);

const globalForDb = globalThis as unknown as { pgPool?: Pool };

// One pool per server process; reused across requests and across dev hot reloads.
const pool =
  globalForDb.pgPool ?? new Pool({ connectionString: postgres.databaseUrl, max: 5 });

if (process.env.NODE_ENV !== "production") globalForDb.pgPool = pool;

export const db = drizzle({ client: pool });
