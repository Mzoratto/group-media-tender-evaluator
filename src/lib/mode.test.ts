import { describe, expect, it } from "vitest";
import { getLlmMode } from "./mode";

describe("getLlmMode", () => {
  it("is live only with the flag on, a key and a model", () => {
    expect(getLlmMode({ ENABLE_LIVE_LLM: "true", ANTHROPIC_API_KEY: "k", LLM_MODEL: "m" })).toEqual({ mode: "live", missing: [] });
  });

  it("is offline by default and names every missing variable", () => {
    expect(getLlmMode({})).toEqual({
      mode: "offline",
      missing: ["ENABLE_LIVE_LLM=true", "ANTHROPIC_API_KEY", "LLM_MODEL"],
    });
  });

  it("treats empty values and any flag other than 'true' as off", () => {
    expect(getLlmMode({ ENABLE_LIVE_LLM: "1", ANTHROPIC_API_KEY: "", LLM_MODEL: "m" })).toEqual({
      mode: "offline",
      missing: ["ENABLE_LIVE_LLM=true", "ANTHROPIC_API_KEY"],
    });
  });
});
