// Must stay the first import: loads .env.local and checks the target before ./reset loads src/db/index.ts.
import "./env";
import { branchName } from "@/db/branches";
import { branchOf } from "./branch";
import { checkBranch, parseSeedTarget } from "./guard";
import { resetDemo } from "./reset";

// npm run demo:reset (branch "dev"), DB_TARGET=test npm run demo:reset, or, by the owner only,
// DB_TARGET=production npm run demo:reset -- --confirm production. The same reset as GET /api/demo/reset (D25).
// Prints the branch name, never a connection string.

async function main(): Promise<void> {
  const target = parseSeedTarget(process.env);
  const direct = process.env.DATABASE_URL_UNPOOLED ?? "";
  const branch = await branchOf(direct);
  checkBranch(target, branch);
  console.log(`Resetting the demo on ${branchName(branch)}…`);
  const summary = await resetDemo(direct);
  console.log(`demo reset done: ${Object.entries(summary).map(([k, v]) => `${v} ${k}`).join(", ")}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
