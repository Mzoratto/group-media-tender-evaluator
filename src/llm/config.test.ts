import { describe, expect, it } from "vitest";
import { llmModels } from "./config";

describe("llmModels", () => {
  it("uses LLM_MODEL for fields and LLM_MODEL_FLAGS for flags", () => {
    expect(llmModels({ LLM_MODEL: "model-a", LLM_MODEL_FLAGS: "model-b" })).toEqual({ fields: "model-a", flags: "model-b", flagsFallback: false });
  });

  it("falls back to LLM_MODEL for flags when LLM_MODEL_FLAGS is unset or empty", () => {
    expect(llmModels({ LLM_MODEL: "model-a" })).toEqual({ fields: "model-a", flags: "model-a", flagsFallback: true });
    expect(llmModels({ LLM_MODEL: "model-a", LLM_MODEL_FLAGS: " " })).toEqual({ fields: "model-a", flags: "model-a", flagsFallback: true });
  });

  it("needs LLM_MODEL", () => {
    expect(() => llmModels({ LLM_MODEL_FLAGS: "model-b" })).toThrow(/LLM_MODEL/);
  });
});
