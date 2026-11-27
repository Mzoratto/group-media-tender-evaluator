import { describe, expect, it } from "vitest";
import { dec } from "@/domain/calc";
import type { StoredBenchmark } from "./benchmark";
import { summariseBenchmarks } from "./benchmark-summary";

const base: Omit<StoredBenchmark, "value" | "year"> = {
  metric: "cpm",
  countryCode: "PL",
  channel: "online_video",
  role: null,
  currency: "PLN",
  amount: null,
  headlinePct: null,
  rateBasis: null,
  sourceOfferId: null,
};
const rec = (value: string, year: number, extra: Partial<StoredBenchmark> = {}): StoredBenchmark => ({ ...base, value: dec(value), year, ...extra });

describe("summariseBenchmarks (D52)", () => {
  it("groups like with like, keeps the latest year, and shows quartiles from five records", () => {
    const [group] = summariseBenchmarks([rec("10", 2026), rec("20", 2026), rec("30", 2026), rec("40", 2026), rec("50", 2026), rec("99", 2025)]);
    expect(group).toMatchObject({ metric: "cpm", countryCode: "PL", channel: "online_video", currency: "PLN", year: 2026, n: 5, status: "quartiles" });
    expect(group.status === "quartiles" && [group.lower.toString(), group.median.toString(), group.upper.toString()]).toEqual(["20", "30", "40"]);
  });

  it("shows only the median from three to four records, and nothing below three", () => {
    const groups = summariseBenchmarks([
      rec("10", 2026),
      rec("20", 2026),
      rec("30", 2026),
      rec("40", 2026),
      rec("5", 2026, { countryCode: "CZ", currency: "CZK" }),
      rec("6", 2026, { countryCode: "CZ", currency: "CZK" }),
    ]);
    const pl = groups.find((g) => g.countryCode === "PL");
    const cz = groups.find((g) => g.countryCode === "CZ");
    expect(pl).toMatchObject({ n: 4, status: "median" });
    expect(pl?.status === "median" && pl.median.toString()).toBe("25");
    expect(cz).toMatchObject({ n: 2, status: "insufficient" });
  });

  it("uses the same scopes as the comparisons: commission across the group, day rates by role and currency", () => {
    const groups = summariseBenchmarks([
      rec("4", 2026, { metric: "commission_pct", countryCode: "CZ", channel: null, currency: null }),
      rec("5", 2026, { metric: "commission_pct", countryCode: "RO", channel: null, currency: null }),
      rec("600", 2026, { metric: "day_rate", countryCode: "SK", channel: null, role: "Media planner", currency: "EUR" }),
      rec("650", 2026, { metric: "day_rate", countryCode: "HR", channel: null, role: "media planner", currency: "EUR" }),
    ]);
    expect(groups.map((g) => [g.metric, g.countryCode, g.role, g.n])).toEqual([
      ["commission_pct", null, null, 2],
      ["day_rate", null, "Media planner", 2],
    ]);
  });
});
