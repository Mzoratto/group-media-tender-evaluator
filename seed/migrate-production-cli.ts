import { readEnv } from "@/db/target";
import { migrateProduction } from "./migrate-production";

// npm run db:migrate:production -- --confirm production (owner only, D26, D55).
migrateProduction(process.argv.slice(2), readEnv(), (line) => console.log(line)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
