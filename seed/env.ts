import { loadEnvLocal, readEnv } from "@/db/target";
import { checkRequest, parseSeedTarget, seedUrls } from "./guard";

// Side-effect module, imported first by seed/run.ts. The seed imports modules that read DATABASE_URL when they
// load (src/db/index.ts), and ES modules run their imports in order: this one puts .env.local into process.env,
// refuses production without --confirm production, and points DATABASE_URL at the target's branch before any of
// those modules load. Messages name variables and branches, never connection strings.
try {
  loadEnvLocal();
  const env = readEnv();
  const target = parseSeedTarget(env);
  // The npm script that runs (db:seed, demo:reset), for the refusal message.
  checkRequest(target, process.argv.slice(2), process.env.npm_lifecycle_event ?? "db:seed");
  const urls = seedUrls(target, env);
  process.env.DB_TARGET = target;
  process.env.DATABASE_URL = urls.pooled;
  process.env.DATABASE_URL_UNPOOLED = urls.direct;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
