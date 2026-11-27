import { describe, expect, it } from "vitest";
import { dec, offerCosts, scenarioFactor, type CountryPlan, type FxTable, type OfferCountryTerms, type OfferCosts } from "@/domain/calc";
import { compareWithGroup, comparisonText, pointsFromField, type BenchmarkPoint, type StoredBenchmark } from "./benchmark";

const offer = { countries: ["PL"], receivedOn: "2026-10-20" };
const ok = <T>(value: T) => ({ ok: true as const, value });
const notStated = { ok: false as const, reason: "not_stated" as const };

// One country, all budget on display at a reference CPM of 10 PLN: 1,000,000 PLN budget buys 100,000,000
// impressions; at the offer's CPM of 10 PLN the media cost is 1,000,000 PLN.
const plan: CountryPlan = {
  countryCode: "PL",
  currency: "PLN",
  budget: dec("1000000"),
  splitPct: { tv: dec("0"), online_video: dec("0"), display: dec("100"), paid_social: dec("0"), ooh: dec("0") },
  refCpm: { tv: null, online_video: null, display: dec("10"), paid_social: null, ooh: null },
};
const fx: FxTable = { PLN: { currency: "PLN", ratePerEur: dec("4"), date: "2026-11-01", source: "test" }, EUR: { currency: "EUR", ratePerEur: dec("1"), date: "2026-11-01", source: "test" } };
function terms(overrides: Partial<OfferCountryTerms>): OfferCountryTerms {
  return {
    pricingModel: ok("commission"),
    feeScope: "per_country",
    cpms: { tv: notStated, online_video: notStated, display: ok(dec("10")), paid_social: notStated, ooh: notStated },
    commission: notStated,
    fixedFeeAnnual: notStated,
    retainerMonthly: notStated,
    rebate: ok({ policy: "none", passBackPct: null }),
    ...overrides,
  };
}
const costsOf = (t: OfferCountryTerms, groupFees: Parameters<typeof offerCosts>[2]["groupFees"] = []): OfferCosts =>
  offerCosts({ PL: plan }, fx, { countries: ["PL"], termsByCountry: { PL: t }, groupFees }, scenarioFactor(dec("0")));

const marginal = { mode: "marginal" as const, tiers: [{ upTo: "500000", ratePct: "5.0" }, { upTo: null, ratePct: "3.0" }] };
const marginalTerms = { mode: "marginal" as const, tiers: [{ upTo: dec("500000"), ratePct: dec("5.0") }, { upTo: null, ratePct: dec("3.0") }] };

describe("pointsFromField", () => {
  it("turns a CPM field into one point for its country, channel and currency, dated by the offer", () => {
    expect(pointsFromField({ fieldKey: "cpm.online_video", countryCode: "PL", value: { amount: "36.20", currency: "PLN" } }, offer, null)).toEqual([
      expect.objectContaining({ metric: "cpm", countryCode: "PL", channel: "online_video", role: null, year: 2026, currency: "PLN" }),
    ]);
  });

  it("benchmarks commission as the effective rate at the expected volume, keeping the headline rate", () => {
    // 5% on the first 500,000 + 3% on the next 500,000 = 40,000 PLN on 1,000,000 PLN media: 4%.
    const costs = costsOf(terms({ commission: ok(marginalTerms) }));
    const [p] = pointsFromField({ fieldKey: "commission", countryCode: "PL", value: marginal }, offer, costs);
    expect([p.metric, p.value.toString(), p.headlinePct?.toString(), p.rateBasis]).toEqual(["commission_pct", "4", "5", "effective"]);
  });

  it("falls back to the headline rate, labelled, when no effective rate can be worked out", () => {
    const unknownMode = { mode: "not_stated" as const, tiers: marginal.tiers };
    const costs = costsOf(terms({ commission: ok({ ...marginalTerms, mode: "not_stated" }) }));
    const [p] = pointsFromField({ fieldKey: "commission", countryCode: "PL", value: unknownMode }, offer, costs);
    expect([p.value.toString(), p.rateBasis]).toEqual(["5", "headline"]);
    expect(pointsFromField({ fieldKey: "commission", countryCode: "PL", value: marginal }, offer, null)[0].rateBasis).toBe("headline");
  });

  it("expresses a country fee as a share of that country's media cost, keeping the amount", () => {
    const fee = { amount: "30000", currency: "PLN", tiers: null };
    const costs = costsOf(terms({ pricingModel: ok("fixed_fee"), fixedFeeAnnual: ok({ amount: dec("30000"), currency: "PLN", tiers: null }) }));
    const [p] = pointsFromField({ fieldKey: "fixed_fee_annual", countryCode: "PL", value: fee }, offer, costs);
    expect([p.metric, p.value.toString(), p.amount?.toString(), p.currency]).toEqual(["fee_pct", "3", "30000", "PLN"]);

    const retainer = costsOf(terms({ pricingModel: ok("retainer"), retainerMonthly: ok({ amount: dec("2500"), currency: "PLN", tiers: null }) }));
    const [r] = pointsFromField({ fieldKey: "retainer_monthly", countryCode: "PL", value: { amount: "2500", currency: "PLN", tiers: null } }, offer, retainer);
    expect([r.value.toString(), r.amount?.toString()]).toEqual(["3", "30000"]);
  });

  it("expresses a group-level fee as a share of group media cost, with no country", () => {
    // 1,000,000 PLN media = 250,000 EUR; a 10,000 EUR fee is 4% of it.
    const fee = { amount: "10000", currency: "EUR", tiers: null };
    const costs = costsOf(terms({ pricingModel: ok("fixed_fee"), feeScope: "group" }), [
      { kind: "fixed_fee_annual", fee: ok({ amount: dec("10000"), currency: "EUR", tiers: null }) },
    ]);
    const [p] = pointsFromField({ fieldKey: "fixed_fee_annual", countryCode: null, value: fee }, { countries: ["PL", "CZ"], receivedOn: "2026-10-20" }, costs);
    expect([p.metric, p.countryCode, p.value.toString(), p.amount?.toString(), p.currency]).toEqual(["fee_pct", null, "4", "10000", "EUR"]);
  });

  it("gives no fee point without a media cost to relate it to", () => {
    expect(pointsFromField({ fieldKey: "fixed_fee_annual", countryCode: "PL", value: { amount: "30000", currency: "PLN", tiers: null } }, offer, null)).toEqual([]);
  });

  it("gives one day-rate point per role; a group-wide rate card has no country", () => {
    const value = [
      { role: "Media planner", dayRate: "650", currency: "EUR" },
      { role: "Programmatic specialist", dayRate: "700", currency: "EUR" },
    ];
    const points = pointsFromField({ fieldKey: "rate_card", countryCode: null, value }, { countries: ["CZ", "PL"], receivedOn: "2026-10-20" }, null);
    expect(points.map((p) => [p.role, p.countryCode, p.value.toString()])).toEqual([
      ["Media planner", null, "650"],
      ["Programmatic specialist", null, "700"],
    ]);
    expect(pointsFromField({ fieldKey: "rate_card", countryCode: null, value }, offer, null)[0].countryCode).toBe("PL");
  });

  it("gives nothing for a value that is not stated or a field that is not a price", () => {
    expect(pointsFromField({ fieldKey: "cpm.tv", countryCode: "PL", value: null }, offer, null)).toEqual([]);
    expect(pointsFromField({ fieldKey: "payment_days", countryCode: null, value: 60 }, offer, null)).toEqual([]);
  });
});

describe("compareWithGroup and comparisonText", () => {
  const base = { role: null, channel: null, amount: null, headlinePct: null, rateBasis: null, sourceOfferId: null };
  const record = (metric: StoredBenchmark["metric"], value: string, year: number, extra: Partial<StoredBenchmark> = {}): StoredBenchmark => ({
    ...base,
    metric,
    countryCode: "PL",
    year,
    value: dec(value),
    currency: metric === "commission_pct" || metric === "fee_pct" ? null : "PLN",
    ...extra,
  });
  const point: BenchmarkPoint = { ...base, metric: "cpm", countryCode: "PL", channel: "online_video", year: 2026, value: dec("37.57"), currency: "PLN" };
  const cpm = (value: string, year: number, extra: Partial<StoredBenchmark> = {}) => record("cpm", value, year, { channel: "online_video", ...extra });

  it("compares a CPM with the latest year of the same country, channel and currency only", () => {
    const records = [cpm("31", 2026), cpm("33.5", 2026), cpm("35", 2026), cpm("10", 2025), cpm("99", 2026, { countryCode: "CZ", currency: "CZK" }), cpm("99", 2026, { channel: "tv" })];
    const result = compareWithGroup(point, records, "own");
    expect(result).toMatchObject({ status: "ok", n: 3, year: 2026, direction: "above" });
    expect(comparisonText(point, result)).toBe("12.1% above the group median CPM for online video in Poland (n = 3, 2026)");
  });

  it("keeps TV as an acronym mid-sentence", () => {
    expect(comparisonText({ ...point, channel: "tv" }, { status: "insufficient_data", n: 1, year: 2026 })).toBe("Group median CPM for TV in Poland: insufficient data (n = 1)");
  });

  it("leaves out every record of the offer being compared", () => {
    const records = [cpm("31", 2026), cpm("33.5", 2026), cpm("37.57", 2026, { sourceOfferId: "own" }), cpm("36", 2026, { sourceOfferId: "own" })];
    expect(compareWithGroup(point, records, "own")).toEqual({ status: "insufficient_data", n: 2, year: 2026 });
  });

  it("shows the effective commission with the headline beside it, against effective rates across the group", () => {
    const commission: BenchmarkPoint = { ...point, metric: "commission_pct", channel: null, currency: null, value: dec("4"), headlinePct: dec("5"), rateBasis: "effective" };
    const rates = ["3.5", "3.8", "4.2"].map((v, i) => record("commission_pct", v, 2026, { countryCode: ["SK", "RO", "LT"][i], rateBasis: "effective" }));
    expect(comparisonText(commission, compareWithGroup(commission, rates, "own"))).toBe(
      "Effective rate 4.00% at expected volume (headline 5.00%): 5.3% above the group median commission rate (n = 3, 2026)",
    );
    const headline = { ...commission, value: dec("5"), rateBasis: "headline" as const };
    expect(comparisonText(headline, compareWithGroup(headline, rates.slice(0, 2), "own"))).toBe(
      "Headline rate 5.00% (no effective rate at expected volume): group median commission rate: insufficient data (n = 2)",
    );
  });

  it("compares fee shares within the country, and group-level fee shares with group-level ones", () => {
    const fee: BenchmarkPoint = { ...point, metric: "fee_pct", channel: null, value: dec("3"), amount: dec("30000"), currency: "PLN" };
    const shares = [record("fee_pct", "2.5", 2026), record("fee_pct", "3.5", 2026), record("fee_pct", "4", 2026), record("fee_pct", "9", 2026, { countryCode: null })];
    expect(comparisonText(fee, compareWithGroup(fee, shares, "own"))).toBe(
      "Fee 3.00% of media cost (30,000.00 PLN a year): 14.3% below the group median fee share in Poland (n = 3, 2026)",
    );
    const group: BenchmarkPoint = { ...fee, countryCode: null, value: dec("4"), amount: dec("10000"), currency: "EUR" };
    expect(comparisonText(group, compareWithGroup(group, shares, "own"))).toBe(
      "Group level: fee 4.00% of group media cost (10,000.00 EUR a year): group median group-level fee share: insufficient data (n = 1)",
    );
  });

  it("compares day rates by role and currency across countries", () => {
    const rate: BenchmarkPoint = { ...point, metric: "day_rate", countryCode: null, channel: null, role: "Programmatic specialist", currency: "EUR", value: dec("700") };
    const days = [
      record("day_rate", "650", 2026, { countryCode: "ME", role: "programmatic specialist", currency: "EUR" }),
      record("day_rate", "690", 2026, { countryCode: "ME", role: "Programmatic specialist", currency: "EUR" }),
      record("day_rate", "700", 2026, { countryCode: "ME", role: "Programmatic specialist", currency: "PLN" }),
    ];
    expect(comparisonText(rate, compareWithGroup(rate, days, "own"))).toBe("Group median day rate for Programmatic specialist (EUR): insufficient data (n = 2)");
  });
});
