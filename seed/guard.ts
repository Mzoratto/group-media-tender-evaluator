import { branchName, NEON_BRANCHES, type NeonBranch } from "@/db/branches";
import { withVerifiedSsl } from "@/db/ssl";
import { resolveDatabaseUrls, type DatabaseUrls } from "@/db/target";

// Guards for `npm run db:seed` (D26: production is seeded only by the owner, or with the owner's explicit OK).
// Pure checks; seed/run.ts applies them before it writes anything. Messages name branches, never URLs.

export type SeedTarget = NeonBranch;

/** DB_TARGET: dev (default), test or production. Anything else is an error, not a silent dev. */
export function parseSeedTarget(env: Record<string, string | undefined>): SeedTarget {
  const raw = env.DB_TARGET ?? "dev";
  if (raw === "dev" || raw === "test" || raw === "production") return raw;
  throw new Error(`DB_TARGET must be dev, test or production (got "${raw}")`);
}

/** `--confirm production` (two arguments) or `--confirm=production`. */
export function hasProductionConfirm(argv: readonly string[]): boolean {
  return argv.includes("--confirm=production") || argv.some((a, i) => a === "--confirm" && argv[i + 1] === "production");
}

/** Production needs the explicit flag; checked before any connection is opened. */
export function checkRequest(target: SeedTarget, argv: readonly string[]): void {
  if (target === "production" && !hasProductionConfirm(argv)) {
    throw new Error(
      "Refusing to seed production. It holds the demo data and is seeded only by the owner or with the owner's OK (D26). " +
        "To proceed: DB_TARGET=production npm run db:seed -- --confirm production",
    );
  }
}

/**
 * The connection must be on the target's own branch (`neon.branch_id`). Catches a DATABASE_URL that points at
 * production while DB_TARGET says dev, and any database that is not one of this project's branches.
 */
export function checkBranch(target: SeedTarget, branchId: string | null): void {
  if (branchId === NEON_BRANCHES[target]) return;
  throw new Error(`Refusing to seed: the connection is on ${branchName(branchId)}, but DB_TARGET=${target} expects ${target}. Check the connection string for ${target}.`);
}

/** The target's connection strings; production's come from PRODUCTION_DATABASE_URL(_UNPOOLED). */
export function seedUrls(target: SeedTarget, env: Record<string, string | undefined>): DatabaseUrls {
  if (target !== "production") return resolveDatabaseUrls(target, env);
  const direct = env.PRODUCTION_DATABASE_URL_UNPOOLED;
  if (!direct) throw new Error("Missing environment variable PRODUCTION_DATABASE_URL_UNPOOLED (the production branch's direct connection string)");
  return { direct: withVerifiedSsl(direct), pooled: withVerifiedSsl(env.PRODUCTION_DATABASE_URL ?? direct) };
}
