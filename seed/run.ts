import { dbTargetFromEnv, readEnv, resolveDatabaseUrls } from "@/db/target";
import { seedDatabase } from "./seed";

// npm run db:seed (branch "dev") or npm run db:seed:test (branch "test"). Connection strings are never printed.
async function main(): Promise<void> {
  const env = readEnv();
  const target = dbTargetFromEnv(env);
  const summary = await seedDatabase(resolveDatabaseUrls(target, env).direct);
  const counts = Object.entries(summary).map(([k, v]) => `${v} ${k}`);
  console.log(`Seeded the ${target} database: ${counts.join(", ")}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
