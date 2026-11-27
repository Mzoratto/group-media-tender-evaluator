import { describe, expect, it } from "vitest";
import { isTransientConnectionError, withRetry } from "./retry";

const err = (code: string): Error => Object.assign(new Error(`connect ${code}`), { code });
const noSleep = async (): Promise<void> => {};

describe("isTransientConnectionError", () => {
  it("treats timeouts, refused, reset and unreachable connections as transient", () => {
    for (const code of ["ETIMEDOUT", "ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN"]) {
      expect(isTransientConnectionError(err(code)), code).toBe(true);
    }
  });

  it("looks inside an AggregateError (one error per resolved address)", () => {
    expect(isTransientConnectionError(new AggregateError([err("ETIMEDOUT"), err("EHOSTUNREACH")]))).toBe(true);
  });

  it("treats pg's own connection timeout as transient", () => {
    expect(isTransientConnectionError(new Error("timeout exceeded when trying to connect"))).toBe(true);
    expect(isTransientConnectionError(new Error("Connection terminated due to connection timeout"))).toBe(true);
  });

  it("does not retry query errors such as a missing table or a bad password", () => {
    expect(isTransientConnectionError(Object.assign(new Error('relation "x" does not exist'), { code: "42P01" }))).toBe(false);
    expect(isTransientConnectionError(Object.assign(new Error("password authentication failed"), { code: "28P01" }))).toBe(false);
  });
});

describe("withRetry", () => {
  it("retries a transient failure and returns the eventual result", async () => {
    let calls = 0;
    const result = await withRetry(
      async () => {
        calls += 1;
        if (calls < 3) throw err("ETIMEDOUT");
        return "connected";
      },
      { delaysMs: [1, 1, 1], sleep: noSleep },
    );
    expect(result).toBe("connected");
    expect(calls).toBe(3);
  });

  it("gives up after the last delay and rethrows the last error", async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls += 1;
          throw err("ECONNREFUSED");
        },
        { delaysMs: [1, 1], sleep: noSleep },
      ),
    ).rejects.toThrow(/ECONNREFUSED/);
    expect(calls).toBe(3);
  });

  it("does not retry a non-transient error", async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls += 1;
          throw Object.assign(new Error("syntax error"), { code: "42601" });
        },
        { delaysMs: [1, 1], sleep: noSleep },
      ),
    ).rejects.toThrow(/syntax/);
    expect(calls).toBe(1);
  });

  it("waits the configured delays between attempts", async () => {
    const waits: number[] = [];
    await expect(
      withRetry(
        async () => {
          throw err("ETIMEDOUT");
        },
        { delaysMs: [300, 1000], sleep: async (ms) => void waits.push(ms) },
      ),
    ).rejects.toThrow();
    expect(waits).toEqual([300, 1000]);
  });
});
