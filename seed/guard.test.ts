import { describe, expect, it } from "vitest";
import { NEON_BRANCHES } from "@/db/branches";
import { checkBranch, checkRequest, hasProductionConfirm, parseSeedTarget } from "./guard";

describe("seed target", () => {
  it("is dev by default, test or production when named, and refuses anything else", () => {
    expect(parseSeedTarget({})).toBe("dev");
    expect(parseSeedTarget({ DB_TARGET: "test" })).toBe("test");
    expect(parseSeedTarget({ DB_TARGET: "production" })).toBe("production");
    // Before this guard, an unknown value (even "production") silently meant dev.
    expect(() => parseSeedTarget({ DB_TARGET: "prod" })).toThrow(/DB_TARGET must be dev, test or production/);
  });
});

describe("production confirmation", () => {
  it("accepts only --confirm production, as two words or one", () => {
    expect(hasProductionConfirm(["--confirm", "production"])).toBe(true);
    expect(hasProductionConfirm(["--confirm=production"])).toBe(true);
    expect(hasProductionConfirm([])).toBe(false);
    expect(hasProductionConfirm(["--confirm"])).toBe(false);
    expect(hasProductionConfirm(["--confirm", "prod"])).toBe(false);
    expect(hasProductionConfirm(["production"])).toBe(false);
  });

  it("refuses production without it, before any connection", () => {
    expect(() => checkRequest("production", [])).toThrow(/--confirm production/);
    expect(() => checkRequest("production", ["--confirm", "production"])).not.toThrow();
    expect(() => checkRequest("dev", [])).not.toThrow();
  });
});

describe("branch check", () => {
  it("passes only when the connection is on the target's own branch", () => {
    expect(() => checkBranch("dev", NEON_BRANCHES.dev)).not.toThrow();
    expect(() => checkBranch("test", NEON_BRANCHES.test)).not.toThrow();
    expect(() => checkBranch("production", NEON_BRANCHES.production)).not.toThrow();
  });

  it("refuses a dev or test target whose connection string points at production", () => {
    expect(() => checkBranch("dev", NEON_BRANCHES.production)).toThrow(/on production .* DB_TARGET=dev expects dev/);
    expect(() => checkBranch("test", NEON_BRANCHES.production)).toThrow(/on production/);
  });

  it("refuses a mismatched, unknown or non-Neon database", () => {
    expect(() => checkBranch("dev", NEON_BRANCHES.test)).toThrow(/on test/);
    expect(() => checkBranch("production", NEON_BRANCHES.dev)).toThrow(/on dev/);
    expect(() => checkBranch("dev", "br-somewhere-else")).toThrow(/unknown branch/);
    expect(() => checkBranch("dev", null)).toThrow(/not a Neon branch/);
  });
});
