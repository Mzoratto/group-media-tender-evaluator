import { describe, expect, it } from "vitest";
import { dec } from "@/domain/calc";
import type { StoredBenchmark } from "./benchmark";
import { matchesFilters, roleOptions } from "./benchmark-filters";
import { summariseBenchmarks } from "./benchmark-summary";

const dayRate = (role: string, value: string, countryCode = "CZ"): StoredBenchmark & { kind: string } => ({
  metric: "day_rate",
  countryCode,
  channel: null,
  role,
  year: 2026,
  value: dec(value),
  currency: "EUR",
  amount: null,
  headlinePct: null,
  rateBasis: null,
  sourceOfferId: null,
  kind: "quoted",
});

// Recorded rate cards state some roles in lower case ("media planner"); seeded records say "Media planner".
const records = [dayRate("Media planner", "600"), dayRate("Media planner", "620", "SK"), dayRate("media planner", "650", "RO"), dayRate("Media buyer", "550")];

describe("day-rate roles that differ only in capitals", () => {
  it("fall into one benchmark group, shown as most records state the role", () => {
    const groups = summariseBenchmarks(records).filter((g) => g.metric === "day_rate");
    expect(groups.map((g) => [g.role, g.n])).toEqual([
      ["Media buyer", 1],
      ["Media planner", 3],
    ]);
  });

  it("are one filter choice, and the choice matches every spelling", () => {
    expect(roleOptions(records)).toEqual([
      ["media buyer", "Media buyer"],
      ["media planner", "Media planner"],
    ]);
    expect(records.filter((r) => matchesFilters(r, { channelOrRole: "media planner" })).map((r) => r.countryCode)).toEqual(["CZ", "SK", "RO"]);
    // A link from before, with the role as stated, still matches all of them.
    expect(records.filter((r) => matchesFilters(r, { channelOrRole: "Media planner" }))).toHaveLength(3);
  });
});
