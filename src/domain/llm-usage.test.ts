import { describe, expect, it } from "vitest";
import { usageText } from "./llm-usage";

describe("usageText", () => {
  it("totals the calls of every model, then lists each model with its steps and unusable answers", () => {
    const text = usageText([
      { model: "claude-haiku-5-5", purposes: ["fields", "suggest_score"], calls: 2, failed: 1, inputTokens: 12_400, outputTokens: 3_050 },
      { model: "claude-sonnet-5-5", purposes: ["flags"], calls: 1, failed: 0, inputTokens: 6_100, outputTokens: 800 },
    ]);
    expect(text.total).toBe("Live model calls for this offer: 3 calls · 18,500 input and 3,850 output tokens");
    expect(text.lines).toEqual([
      "claude-haiku-5-5: 2 calls (fields, score suggestions), 1 unusable · 12,400 input, 3,050 output",
      "claude-sonnet-5-5: 1 call (flags) · 6,100 input, 800 output",
    ]);
  });

  it("says so when no live call was made for the offer (seeded offers)", () => {
    expect(usageText([])).toEqual({ total: "Live model calls for this offer: none made from this app", lines: [] });
  });
});
