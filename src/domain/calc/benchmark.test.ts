import { describe, expect, it } from "vitest";
import { latestYearSample, median } from "./benchmark";
import { dec } from "./money";

describe("median", () => {
  it("odd count: the middle value", () => {
    expect(median([dec("3"), dec("1"), dec("2")]).toString()).toBe("2");
  });

  it("even count: the mean of the two middle values", () => {
    expect(median([dec("4"), dec("1"), dec("3"), dec("2")]).toString()).toBe("2.5");
  });

  it("rejects an empty sample", () => {
    expect(() => median([])).toThrow();
  });
});

describe("latestYearSample", () => {
  it("returns only the values of the most recent year", () => {
    const sample = latestYearSample([
      { year: 2025, value: dec("90") },
      { year: 2026, value: dec("100") },
      { year: 2026, value: dec("95") },
      { year: 2025, value: dec("88") },
    ]);
    expect(sample?.year).toBe(2026);
    expect(sample?.values.map(String).sort()).toEqual(["100", "95"]);
  });

  it("is null without records", () => {
    expect(latestYearSample([])).toBeNull();
  });
});
