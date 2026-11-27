import { parseEnv } from "@neon/env";
import { drizzle } from "drizzle-orm/node-postgres";
import neonConfig from "../../neon";
import { RetryingPool } from "./retrying-pool";
import { withVerifiedSsl } from "./ssl";

// App traffic uses the pooled DATABASE_URL (PgBouncer, "-pooler" host).
// Migrations and the seed use DATABASE_URL_UNPOOLED (see drizzle.config.ts and src/db/target.ts).
const { postgres } = parseEnv(neonConfig, ["DATABASE_URL"]);

const globalForDb = globalThis as unknown as { pgPool?: RetryingPool };

// One pool per server process; reused across requests and across dev hot reloads.
const pool =
  globalForDb.pgPool ?? new RetryingPool({ connectionString: withVerifiedSsl(postgres.databaseUrl), max: 5 });

if (process.env.NODE_ENV !== "production") globalForDb.pgPool = pool;

export const db = drizzle({ client: pool });
