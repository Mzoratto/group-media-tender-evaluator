import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

// `npm run db:seed` as a person runs it: a fresh process whose environment has no database variables, so the
// script must load .env.local itself before the database module (it failed with "DATABASE_URL is missing" until
// this was fixed). Production is never contacted: its cases stop before connecting, or connect to test.
const run = promisify(execFile);

/** Runs an npm script with only PATH and HOME plus the given variables; never the test process's own env. */
async function npm(args: string[], extra: Record<string, string> = {}): Promise<{ code: number; out: string }> {
  try {
    const { stdout, stderr } = await run("npm", ["run", "--silent", ...args], {
      cwd: process.cwd(),
      // Deliberately without NODE_ENV or any database variable (Next's types declare NODE_ENV as always set).
      env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...extra } as unknown as NodeJS.ProcessEnv,
      timeout: 120_000,
    });
    return { code: 0, out: stdout + stderr };
  } catch (error) {
    const e = error as { code?: number; stdout?: string; stderr?: string };
    return { code: e.code ?? 1, out: (e.stdout ?? "") + (e.stderr ?? "") };
  }
}

describe("npm run db:seed", () => {
  it("seeds the test branch from a clean environment", async () => {
    const result = await npm(["db:seed:test"]);
    // Main tender, planted-cases sample, e-auction sample (slice 12) and the completed tender.
    expect(result.out).toMatch(/^Seeded the test database: 8 users, 4 tenders/m);
    expect(result.code).toBe(0);
  });

  it("refuses production without --confirm production, before connecting", async () => {
    const result = await npm(["db:seed"], { DB_TARGET: "production" });
    expect(result.code).toBe(1);
    expect(result.out).toContain("Refusing to write to production");
    expect(result.out).toContain("To proceed: DB_TARGET=production npm run db:seed -- --confirm production");
    expect(result.out).not.toContain("Seeded");
  });

  it("refuses a connection that is not on the target's branch, even with the flag", async () => {
    // Production confirmed, but its connection string points at the test branch: the branch check must stop it.
    const testUrl = process.env.TEST_DATABASE_URL_UNPOOLED ?? "";
    expect(testUrl).not.toBe("");
    const result = await npm(["db:seed", "--", "--confirm", "production"], { DB_TARGET: "production", PRODUCTION_DATABASE_URL_UNPOOLED: testUrl });
    expect(result.code).toBe(1);
    expect(result.out).toContain("the connection is on test");
    expect(result.out).toContain("DB_TARGET=production expects production");
    expect(result.out).not.toContain("Seeded");
  });

  it("refuses an unknown DB_TARGET instead of falling back to dev", async () => {
    const result = await npm(["db:seed"], { DB_TARGET: "prod" });
    expect(result.code).toBe(1);
    expect(result.out).toContain("DB_TARGET must be dev, test or production");
  });
});
