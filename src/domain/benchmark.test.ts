import { describe, expect, it } from "vitest";
import { dec } from "@/domain/calc";
import { compareWithGroup, comparisonText, pointsFromField, type StoredBenchmark } from "./benchmark";

const offer = { countries: ["PL"], receivedOn: "2026-10-20" };

describe("pointsFromField", () => {
  it("turns a CPM field into one point for its country, channel and currency, dated by the offer", () => {
    expect(pointsFromField({ fieldKey: "cpm.online_video", countryCode: "PL", value: { amount: "36.20", currency: "PLN" } }, offer)).toEqual([
      expect.objectContaining({ metric: "cpm", countryCode: "PL", channel: "online_video", role: null, year: 2026, currency: "PLN", basis: null }),
    ]);
  });

  it("uses the first-tier rate as the commission level", () => {
    const [p] = pointsFromField(
      { fieldKey: "commission", countryCode: "CZ", value: { mode: "marginal", tiers: [{ upTo: "25000000", ratePct: "4.5" }, { upTo: null, ratePct: "3.0" }] } },
      offer,
    );
    expect([p.metric, p.value.toString(), p.currency, p.basis]).toEqual(["commission_pct", "4.5", null, "first-tier rate"]);
  });

  it("annualises a monthly retainer as a fee level", () => {
    const [p] = pointsFromField({ fieldKey: "retainer_monthly", countryCode: "SK", value: { amount: "2500", currency: "EUR", tiers: null } }, offer);
    expect([p.metric, p.value.toString(), p.currency, p.basis]).toEqual(["fee_annual", "30000", "EUR", "monthly retainer × 12"]);
  });

  it("gives one day-rate point per role; a group-wide rate card has no country", () => {
    const value = [
      { role: "Media planner", dayRate: "650", currency: "EUR" },
      { role: "Programmatic specialist", dayRate: "700", currency: "EUR" },
    ];
    const points = pointsFromField({ fieldKey: "rate_card", countryCode: null, value }, { countries: ["CZ", "PL"], receivedOn: "2026-10-20" });
    expect(points.map((p) => [p.role, p.countryCode, p.value.toString()])).toEqual([
      ["Media planner", null, "650"],
      ["Programmatic specialist", null, "700"],
    ]);
    // A local agency's rate card belongs to its one country.
    expect(pointsFromField({ fieldKey: "rate_card", countryCode: null, value }, offer)[0].countryCode).toBe("PL");
  });

  it("gives nothing for a value that is not stated or a field that is not a price", () => {
    expect(pointsFromField({ fieldKey: "cpm.tv", countryCode: "PL", value: null }, offer)).toEqual([]);
    expect(pointsFromField({ fieldKey: "payment_days", countryCode: null, value: 60 }, offer)).toEqual([]);
  });
});

describe("compareWithGroup", () => {
  const cpm = (value: string, year: number, extra: Partial<StoredBenchmark> = {}): StoredBenchmark => ({
    metric: "cpm",
    countryCode: "PL",
    channel: "online_video",
    role: null,
    year,
    value: dec(value),
    currency: "PLN",
    sourceOfferId: null,
    ...extra,
  });
  const point = { metric: "cpm" as const, countryCode: "PL", channel: "online_video", role: null, year: 2026, value: dec("37.57"), currency: "PLN", basis: null };

  it("compares with the latest year of the same country, channel and currency only", () => {
    const records = [cpm("31", 2026), cpm("33.5", 2026), cpm("35", 2026), cpm("10", 2025), cpm("99", 2026, { countryCode: "CZ", currency: "CZK" }), cpm("99", 2026, { channel: "tv" })];
    const result = compareWithGroup(point, records, "own");
    expect(result).toMatchObject({ status: "ok", n: 3, year: 2026, direction: "above" });
    expect(comparisonText(point, result)).toBe("12.1% above the group median CPM for online video in Poland (n = 3, 2026)");
  });

  it("keeps TV as an acronym mid-sentence", () => {
    const tv = { ...point, channel: "tv" };
    expect(comparisonText(tv, { status: "insufficient_data", n: 1, year: 2026 })).toBe("Group median CPM for TV in Poland: insufficient data (n = 1)");
  });

  it("leaves out every record of the offer being compared", () => {
    const records = [cpm("31", 2026), cpm("33.5", 2026), cpm("37.57", 2026, { sourceOfferId: "own" }), cpm("36", 2026, { sourceOfferId: "own" })];
    const result = compareWithGroup(point, records, "own");
    expect(result).toEqual({ status: "insufficient_data", n: 2, year: 2026 });
    expect(comparisonText(point, result)).toBe("Group median CPM for online video in Poland: insufficient data (n = 2)");
  });

  it("compares commission levels across the whole group, and day rates by role and currency", () => {
    const commission = { ...point, metric: "commission_pct" as const, countryCode: "CZ", channel: null, currency: null, value: dec("4.5"), basis: "first-tier rate" };
    const rates = ["3.5", "4", "5"].map((v, i) => cpm(v, 2026, { metric: "commission_pct", countryCode: ["SK", "RO", "LT"][i], channel: null, currency: null }));
    const result = compareWithGroup(commission, rates, "own");
    expect(comparisonText(commission, result)).toBe("12.5% above the group median commission, first-tier rate (n = 3, 2026)");

    const rate = { ...point, metric: "day_rate" as const, countryCode: null, channel: null, role: "Programmatic specialist", currency: "EUR", value: dec("700") };
    const days = [cpm("650", 2026, { metric: "day_rate", countryCode: "ME", channel: null, role: "programmatic specialist", currency: "EUR" }), cpm("690", 2026, { metric: "day_rate", countryCode: "ME", channel: null, role: "Programmatic specialist", currency: "EUR" }), cpm("700", 2026, { metric: "day_rate", countryCode: "ME", channel: null, role: "Programmatic specialist", currency: "PLN" })];
    expect(comparisonText(rate, compareWithGroup(rate, days, "own"))).toBe("Group median day rate for Programmatic specialist (EUR): insufficient data (n = 2)");
  });
});
