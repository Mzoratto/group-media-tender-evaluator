import { describe, expect, it } from "vitest";
import { dec } from "./money";
import { aggregateScores, commercialScore, priceScores, scenarioScore, weightedScore } from "./scoring";

describe("commercialScore", () => {
  it("gives the lowest complete total 5 and the others proportionally less", () => {
    expect(commercialScore(dec("390000"), dec("390000")).toString()).toBe("5");
    expect(commercialScore(dec("391872"), dec("390000")).toFixed(4)).toBe("4.9761");
  });
});

describe("priceScores", () => {
  it("scores complete totals against the lowest complete one; incomplete offers get none", () => {
    const scores = priceScores([
      { offerId: "a", totalEur: dec("391872") },
      { offerId: "b", totalEur: dec("390000") },
      { offerId: "c", totalEur: null },
    ]);
    expect(scores.get("b")?.score?.toString()).toBe("5");
    expect(scores.get("a")?.score?.toFixed(4)).toBe("4.9761");
    expect(scores.get("a")?.lowestEur?.toString()).toBe("390000");
    expect(scores.get("c")).toEqual({ score: null, lowestEur: dec("390000"), totalEur: null });
  });

  it("gives nobody a price score when no offer is complete", () => {
    expect(priceScores([{ offerId: "a", totalEur: null }]).get("a")?.score).toBeNull();
  });
});

describe("aggregateScores", () => {
  it("returns null without scores, and mean, spread and count otherwise", () => {
    expect(aggregateScores([])).toBeNull();
    expect(aggregateScores([4])).toEqual({ mean: dec("4"), spread: 0, n: 1 });
    expect(aggregateScores([4, 5])).toEqual({ mean: dec("4.5"), spread: 1, n: 2 });
    const three = aggregateScores([5, 3, 4]);
    expect(three?.mean.toString()).toBe("4");
    expect(three?.spread).toBe(2);
  });
});

describe("weightedScore", () => {
  it("is Σ weight × score / 5, at most 100", () => {
    const all5 = weightedScore([
      { criterion: "Price", weight: 40, score: dec("5") },
      { criterion: "Strategy", weight: 60, score: dec("5") },
    ]);
    expect(all5).toEqual({ value: dec("100"), missing: [] });
  });

  it("reproduces the worked example: A 94.76, B 80.00", () => {
    const a = weightedScore([
      { criterion: "Price", weight: 50, score: commercialScore(dec("391872"), dec("390000")) },
      { criterion: "Strategy", weight: 50, score: aggregateScores([5, 4])?.mean ?? null },
    ]);
    const b = weightedScore([
      { criterion: "Price", weight: 50, score: dec("5") },
      { criterion: "Strategy", weight: 50, score: dec("3") },
    ]);
    expect(a.value?.toFixed(2)).toBe("94.76");
    expect(b.value?.toFixed(2)).toBe("80.00");
  });

  it("is incomplete, naming what is missing, when any criterion has no score", () => {
    expect(
      weightedScore([
        { criterion: "Price", weight: 40, score: null },
        { criterion: "Team", weight: 60, score: dec("4") },
      ]),
    ).toEqual({ value: null, missing: ["Price"] });
  });
});

describe("scenarioScore", () => {
  it("weights each country's score by its budget in EUR", () => {
    const score = scenarioScore([
      { countryCode: "CZ", weighted: dec("90"), budgetEur: dec("3000000") },
      { countryCode: "PL", weighted: dec("70"), budgetEur: dec("1000000") },
    ]);
    expect(score?.toString()).toBe("85");
  });

  it("is null when any country has no score", () => {
    expect(scenarioScore([{ countryCode: "CZ", weighted: null, budgetEur: dec("1") }])).toBeNull();
    expect(scenarioScore([])).toBeNull();
  });
});
