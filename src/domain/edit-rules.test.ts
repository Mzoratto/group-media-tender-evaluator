import { describe, expect, it } from "vitest";
import {
  parseChecklistText,
  parseCoordinationCost,
  parseFxRate,
  parseNearTieTolerance,
  parseReferenceCpm,
  parseReviewNote,
  parseScore,
  parseScoreTolerance,
  parseScenarioPercentages,
} from "./edit-rules";

describe("parseCoordinationCost", () => {
  it("accepts zero and positive amounts with up to 2 decimals, normalised", () => {
    expect(parseCoordinationCost("0")).toEqual({ ok: true, value: "0.00" });
    expect(parseCoordinationCost(" 25000,5 ")).toEqual({ ok: true, value: "25000.50" });
  });

  it("rejects negatives, more than 2 decimals and text", () => {
    expect(parseCoordinationCost("-1").ok).toBe(false);
    expect(parseCoordinationCost("1.234").ok).toBe(false);
    expect(parseCoordinationCost("abc").ok).toBe(false);
    expect(parseCoordinationCost("").ok).toBe(false);
  });
});

describe("parseScenarioPercentages", () => {
  it("accepts low in [-90, 0] and high in [0, 300]", () => {
    expect(parseScenarioPercentages("-20", "20")).toEqual({ ok: true, value: { low: "-20.00", high: "20.00" } });
    expect(parseScenarioPercentages("-90", "300").ok).toBe(true);
  });

  it("reports each out-of-range field", () => {
    expect(parseScenarioPercentages("5", "-1")).toEqual({
      ok: false,
      errors: { low: "Low must be between -90 and 0.", high: "High must be between 0 and 300." },
    });
  });
});

describe("parseFxRate", () => {
  const today = "2026-11-27";

  it("accepts a positive rate (up to 6 decimals), a past or current date and a source", () => {
    expect(parseFxRate({ rate: "24.95", date: "2026-11-27", source: "Buyer's treasury rate" }, today)).toEqual({
      ok: true,
      value: { rate: "24.950000", date: "2026-11-27", source: "Buyer's treasury rate" },
    });
  });

  it("rejects zero, too many decimals, a future date and an empty or long source", () => {
    const result = parseFxRate({ rate: "0", date: "2026-11-28", source: "" }, today);
    expect(result).toEqual({
      ok: false,
      errors: {
        rate: "Enter a rate greater than 0 with up to 6 decimals.",
        date: "The rate date cannot be in the future.",
        source: "Enter a source label of 1 to 80 characters.",
      },
    });
    const longSource = parseFxRate({ rate: "4.1234567", date: "2026-11-01", source: "x".repeat(81) }, today);
    expect(longSource.ok === false && Object.keys(longSource.errors)).toEqual(["rate", "source"]);
  });

  it("rejects a date that is not a real calendar date", () => {
    expect(parseFxRate({ rate: "4.3", date: "2026-02-30", source: "s" }, today).ok).toBe(false);
  });
});

describe("parseNearTieTolerance", () => {
  it("accepts 0 to 20 percent with up to 2 decimals", () => {
    expect(parseNearTieTolerance("1")).toEqual({ ok: true, value: "1.00" });
    expect(parseNearTieTolerance("0,5")).toEqual({ ok: true, value: "0.50" });
    expect(parseNearTieTolerance("0").ok).toBe(true);
  });

  it("rejects negatives and values above 20", () => {
    expect(parseNearTieTolerance("-1").ok).toBe(false);
    expect(parseNearTieTolerance("25").ok).toBe(false);
  });
});

describe("parseReferenceCpm", () => {
  it("accepts a positive CPM with up to 4 decimals", () => {
    expect(parseReferenceCpm("62.5")).toEqual({ ok: true, value: "62.5000" });
  });

  it("rejects zero and negatives", () => {
    expect(parseReferenceCpm("0").ok).toBe(false);
    expect(parseReferenceCpm("-3").ok).toBe(false);
  });
});

describe("parseChecklistText", () => {
  it("trims and accepts 5 to 300 characters; the Placeholder: prefix marks a placeholder", () => {
    expect(parseChecklistText("  Check approvals  ")).toEqual({ ok: true, value: { text: "Check approvals", isPlaceholder: false } });
    expect(parseChecklistText("Placeholder: confirm rules")).toEqual({ ok: true, value: { text: "Placeholder: confirm rules", isPlaceholder: true } });
    expect(parseChecklistText("abc").ok).toBe(false);
    expect(parseChecklistText("x".repeat(301)).ok).toBe(false);
  });
});

describe("parseReviewNote", () => {
  it("treats an empty note as none and caps notes at 500 characters", () => {
    expect(parseReviewNote("   ")).toEqual({ ok: true, value: null });
    expect(parseReviewNote(" Negotiate pass-back ")).toEqual({ ok: true, value: "Negotiate pass-back" });
    expect(parseReviewNote("x".repeat(501)).ok).toBe(false);
  });
});

describe("parseScore", () => {
  it("accepts a whole score from 1 to 5 with a comment of 10 to 1000 characters", () => {
    expect(parseScore("4", "  Clear group plan.  ")).toEqual({ ok: true, value: { score: 4, comment: "Clear group plan." } });
  });

  it("names every problem", () => {
    expect(parseScore("6", "short")).toEqual({
      ok: false,
      errors: { score: "Choose a score from 1 to 5.", comment: "Write a comment of 10 to 1000 characters." },
    });
    expect(parseScore("3.5", "A long enough comment").ok).toBe(false);
    expect(parseScore("", "A long enough comment").ok).toBe(false);
  });
});

describe("parseScoreTolerance", () => {
  it("accepts 0 to 10 points with up to 2 decimals, normalised", () => {
    expect(parseScoreTolerance("1")).toEqual({ ok: true, value: "1.00" });
    expect(parseScoreTolerance("0,5")).toEqual({ ok: true, value: "0.50" });
    expect(parseScoreTolerance("10.01").ok).toBe(false);
    expect(parseScoreTolerance("-1").ok).toBe(false);
  });
});
