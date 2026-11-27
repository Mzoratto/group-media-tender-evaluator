import { describe, expect, it } from "vitest";
import { compareToMedian, latestYearSample, median, quartiles } from "./benchmark";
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

describe("quartiles (linear interpolation between closest ranks, as Excel QUARTILE.INC / R type 7)", () => {
  const q = (values: string[]) => {
    const r = quartiles(values.map((v) => dec(v)));
    return [r.lower.toString(), r.median.toString(), r.upper.toString()];
  };

  it("gives the exact ranks for five values", () => {
    // Positions (n − 1) × p = 1, 2, 3 on 10, 20, 30, 40, 50.
    expect(q(["50", "10", "40", "20", "30"])).toEqual(["20", "30", "40"]);
  });

  it("interpolates between ranks", () => {
    // Six values: positions 1.25, 2.5, 3.75 → 2 + 0.25 × 1, 3 + 0.5 × 1, 4 + 0.75 × 1.
    expect(q(["1", "2", "3", "4", "5", "6"])).toEqual(["2.25", "3.5", "4.75"]);
    // Seven values with uneven gaps: positions 1.5, 3, 4.5.
    expect(q(["1", "3", "4", "10", "12", "20", "40"])).toEqual(["3.5", "10", "16"]);
  });

  it("agrees with median() on the middle value", () => {
    const values = ["7", "1", "9", "4", "12", "3"].map((v) => dec(v));
    expect(quartiles(values).median.equals(median(values))).toBe(true);
  });

  it("rejects an empty sample", () => {
    expect(() => quartiles([])).toThrow();
  });
});
