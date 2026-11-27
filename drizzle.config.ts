import { defineConfig } from "drizzle-kit";
import { dbTargetFromEnv, readEnv, resolveDatabaseUrls } from "./src/db/target";

// Migrations always use the direct (unpooled) connection. DB_TARGET=test selects the Neon "test" branch.
const env = readEnv();

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: { url: resolveDatabaseUrls(dbTargetFromEnv(env), env).direct },
  strict: true,
  verbose: false,
});
