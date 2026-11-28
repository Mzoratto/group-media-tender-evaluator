import { describe, expect, it } from "vitest";
import { dec } from "@/domain/calc";
import { insufficientPairs, referenceCpmSnapshot, type CpmRecord } from "./reference-cpm";

const cpm = (countryCode: string, channel: string, value: string, year = 2026, recordedOn = "2026-06-01", currency = countryCode === "CZ" ? "CZK" : "EUR"): CpmRecord => ({
  countryCode,
  channel,
  currency,
  year,
  value: dec(value),
  recordedOn,
});

describe("referenceCpmSnapshot (D3)", () => {
  const records = [
    cpm("CZ", "tv", "90"),
    cpm("CZ", "tv", "100"),
    cpm("CZ", "tv", "120"),
    cpm("CZ", "tv", "60", 2025), // an older year: not in the latest-year sample
    cpm("CZ", "tv", "500", 2026, "2026-12-01"), // dated after the tender was created: left out
    cpm("CZ", "tv", "400", 2026, "2026-06-01", "EUR"), // another currency: left out
    cpm("SK", "tv", "8"),
    cpm("SK", "tv", "9"),
  ];
  const snapshot = referenceCpmSnapshot(records, ["CZ", "SK"], "2026-11-28");

  it("takes the median of the latest year in the country's currency, from records dated before the tender", () => {
    expect(snapshot.find((r) => r.countryCode === "CZ" && r.channel === "tv")).toEqual({ countryCode: "CZ", channel: "tv", cpmLocal: "100.0000", sourceYear: 2026, sampleSize: 3 });
  });

  it("leaves a pair with fewer than three records without a reference CPM, and lists it", () => {
    expect(snapshot.find((r) => r.countryCode === "SK" && r.channel === "tv")).toEqual({ countryCode: "SK", channel: "tv", cpmLocal: null, sourceYear: null, sampleSize: 2 });
    // Every channel of both countries is in the snapshot; all but CZ TV lack data here.
    expect(snapshot).toHaveLength(10);
    expect(insufficientPairs(snapshot)).toHaveLength(9);
    expect(insufficientPairs(snapshot)).toContainEqual({ country: "SK", channel: "tv", n: 2 });
  });
});
