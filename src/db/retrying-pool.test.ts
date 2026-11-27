import { afterEach, describe, expect, it, vi } from "vitest";
import { RetryingPool } from "./retrying-pool";

// Port 1 on localhost refuses connections immediately: a real transient failure, no network needed.
const unreachable = "postgresql://nobody:x@127.0.0.1:1/none";

afterEach(() => vi.restoreAllMocks());

describe("RetryingPool", () => {
  it("retries a refused connection for pool.query, then reports the original error", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pool = new RetryingPool({ connectionString: unreachable }, [1, 1]);
    await expect(pool.query("select 1")).rejects.toThrow(/ECONNREFUSED/);
    expect(warn).toHaveBeenCalledTimes(2);
    await pool.end();
  });

  it("retries pool.connect() used by transactions as well", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const pool = new RetryingPool({ connectionString: unreachable }, [1]);
    await expect(pool.connect()).rejects.toThrow(/ECONNREFUSED/);
    expect(warn).toHaveBeenCalledTimes(1);
    await pool.end();
  });
});
