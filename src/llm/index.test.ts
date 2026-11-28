import { describe, expect, it } from "vitest";
import { getLlmProvider, LiveModeOff, RateLimited, reserveLlmCalls } from "./index";

describe("getLlmProvider", () => {
  it("throws LiveModeOff naming the missing variables, never values", () => {
    try {
      getLlmProvider({ ENABLE_LIVE_LLM: "true", ANTHROPIC_API_KEY: "secret-value" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(LiveModeOff);
      expect((error as LiveModeOff).missing).toEqual(["LLM_MODEL"]);
      expect((error as Error).message).not.toContain("secret-value");
    }
  });
});

describe("reserveLlmCalls", () => {
  it("allows ten calls an hour, counts an upload as two, and frees calls after an hour", () => {
    const store: number[] = [];
    const t0 = 1_000_000;
    for (let i = 0; i < 4; i++) reserveLlmCalls(2, t0 + i, store);
    reserveLlmCalls(1, t0 + 10, store);
    expect(store).toHaveLength(9);
    expect(() => reserveLlmCalls(2, t0 + 20, store)).toThrow(RateLimited);
    // Nothing was reserved by the refused request.
    expect(store).toHaveLength(9);
    reserveLlmCalls(1, t0 + 30, store);
    expect(() => reserveLlmCalls(1, t0 + 40, store)).toThrow(/about 60 minutes/);
    // An hour after the first calls, two slots are free again.
    reserveLlmCalls(2, t0 + 60 * 60 * 1000 + 1, store);
  });
});
