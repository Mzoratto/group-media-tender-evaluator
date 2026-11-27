import { describe, expect, it } from "vitest";
import { compareToMedian, latestYearSample, median } from "./benchmark";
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

describe("compareToMedian", () => {
  const sample = ["90", "100", "110"].map((v) => dec(v));

  it("gives the signed difference to the median in % of the median, to one decimal", () => {
    const above = compareToMedian(dec("112"), sample);
    expect(above).toMatchObject({ status: "ok", n: 3, direction: "above" });
    expect(above.status === "ok" && above.deltaPct.toString()).toBe("12");
    const below = compareToMedian(dec("96.66"), sample);
    expect(below.status === "ok" && [below.direction, below.deltaPct.toString()]).toEqual(["below", "-3.3"]);
  });

  it("says 'at' when the difference rounds to zero", () => {
    expect(compareToMedian(dec("100.04"), sample)).toMatchObject({ status: "ok", direction: "at" });
  });

  it("reports insufficient data below three values, with no percentage", () => {
    expect(compareToMedian(dec("100"), sample.slice(0, 2))).toEqual({ status: "insufficient_data", n: 2 });
    expect(compareToMedian(dec("100"), [])).toEqual({ status: "insufficient_data", n: 0 });
  });
});
