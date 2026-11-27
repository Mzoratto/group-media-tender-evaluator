import { describe, expect, it } from "vitest";
import { dec } from "./money";
import { compareScores } from "./near-tie";
import { optionScoreComponents, pointsForCostGap, priceWeightSensitivity, scoreAtPriceWeight } from "./sensitivity";

describe("compareScores", () => {
  it("names a clear leader when the gap reaches the tolerance", () => {
    expect(compareScores([{ id: "a", score: dec("85") }, { id: "b", score: dec("83") }], dec("1"))).toEqual({
      kind: "clear",
      bestId: "a",
      nextId: "b",
      diffPoints: dec("2"),
      withinTolerance: ["a"],
    });
  });

  it("calls options within the tolerance of the best effectively equal, listing all of them", () => {
    const result = compareScores(
      [
        { id: "mix", score: dec("82.51") },
        { id: "omb", score: dec("83.21") },
        { id: "tes", score: dec("83.02") },
      ],
      dec("1"),
    );
    expect(result).toMatchObject({ kind: "near_tie", bestId: "omb", nextId: "tes", withinTolerance: ["omb", "tes", "mix"] });
    expect(result?.kind !== "only" && result?.diffPoints.toFixed(2)).toBe("0.19");
  });

  it("handles a single option and no options", () => {
    expect(compareScores([{ id: "a", score: dec("80") }], dec("1"))).toEqual({ kind: "only", bestId: "a", withinTolerance: ["a"] });
    expect(compareScores([], dec("1"))).toBeNull();
  });
});

describe("optionScoreComponents", () => {
  it("splits an option's score into its price-only and quality-only scores (0–100), budget-weighted", () => {
    const parts = optionScoreComponents([
      { budgetEur: dec("3"), price: dec("5"), hand: [{ weight: 60, score: dec("4") }] },
      { budgetEur: dec("1"), price: dec("4"), hand: [{ weight: 60, score: dec("2") }] },
    ]);
    // price-only: (100 × 3 + 80 × 1) / 4 = 95; quality-only: (80 × 3 + 40 × 1) / 4 = 70
    expect(parts?.priceOnly.toString()).toBe("95");
    expect(parts?.qualityOnly.toString()).toBe("70");
    // At the 40/60 weights the option scores 0.4 × 95 + 0.6 × 70 = 80.
    expect(parts && scoreAtPriceWeight(parts, dec("40")).toString()).toBe("80");
  });

  it("is null when any country lacks a score", () => {
    expect(optionScoreComponents([{ budgetEur: dec("1"), price: null, hand: [{ weight: 60, score: dec("4") }] }])).toBeNull();
  });
});

describe("priceWeightSensitivity", () => {
  const cheap = { id: "cheap", priceOnly: dec("100"), qualityOnly: dec("80") };
  const good = { id: "good", priceOnly: dec("90"), qualityOnly: dec("90") };
  const dominated = { id: "dominated", priceOnly: dec("85"), qualityOnly: dec("70") };

  it("finds the price weight at which the leader changes, other weights scaled proportionally", () => {
    const result = priceWeightSensitivity([cheap, good, dominated], dec("40"));
    expect(result.leaderAtCurrent).toBe("good");
    expect(result.segments.map((s) => [s.from.toString(), s.to.toString(), s.leaderId])).toEqual([
      ["0", "50", "good"],
      ["50", "100", "cheap"],
    ]);
  });

  it("says when no weight between 0 and 100 changes the leader", () => {
    const result = priceWeightSensitivity([good, dominated], dec("40"));
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]).toMatchObject({ leaderId: "good" });
  });
});

describe("pointsForCostGap", () => {
  it("translates a cost gap into score points at the price weight: 5% at weight 40 is about 2 points", () => {
    expect(pointsForCostGap(dec("5"), 40).toFixed(2)).toBe("1.90");
    expect(pointsForCostGap(dec("0"), 40).toString()).toBe("0");
  });
});
