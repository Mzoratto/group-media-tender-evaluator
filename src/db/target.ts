import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { withVerifiedSsl } from "./ssl";

// Connection strings for scripts (migrations, seed, test setup). The app itself uses src/db/index.ts.
// Values are never printed; errors name variables only.

export type DbTarget = "dev" | "test";
export type DatabaseUrls = { pooled: string; direct: string };

/** .env.local values, overridden by the process environment. */
export function readEnv(): Record<string, string | undefined> {
  const file = path.join(process.cwd(), ".env.local");
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
  return { ...fromFile, ...process.env };
}

/**
 * Puts .env.local into process.env for scripts (values already set win), so modules that read process.env when
 * they load (src/db/index.ts) see them. Call it before importing such a module.
 */
export function loadEnvLocal(): void {
  for (const [key, value] of Object.entries(readEnv())) {
    if (process.env[key] === undefined && value !== undefined) process.env[key] = value;
  }
}

export function dbTargetFromEnv(env: Record<string, string | undefined> = process.env): DbTarget {
  return env.DB_TARGET === "test" ? "test" : "dev";
}

function required(env: Record<string, string | undefined>, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing environment variable ${name} (set it in .env.local; see .env.example)`);
  return value;
}

/**
 * Resolves the URLs for a target and refuses to mix them up: the test target never points at the
 * development/demo database, and the dev target never points at the test branch.
 */
export function resolveDatabaseUrls(target: DbTarget, env = readEnv()): DatabaseUrls {
  const dev = { pooled: required(env, "DATABASE_URL"), direct: required(env, "DATABASE_URL_UNPOOLED") };
  const test = { pooled: env.TEST_DATABASE_URL, direct: env.TEST_DATABASE_URL_UNPOOLED };
  const overlaps = [test.pooled, test.direct].some((u) => u !== undefined && (u === dev.pooled || u === dev.direct));
  if (overlaps) {
    throw new Error("TEST_DATABASE_URL(_UNPOOLED) must not equal DATABASE_URL(_UNPOOLED): tests never run on the demo data");
  }
  const chosen = target === "dev" ? dev : { pooled: required(env, "TEST_DATABASE_URL"), direct: required(env, "TEST_DATABASE_URL_UNPOOLED") };
  return { pooled: withVerifiedSsl(chosen.pooled), direct: withVerifiedSsl(chosen.direct) };
}
