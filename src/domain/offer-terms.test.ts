import { describe, expect, it } from "vitest";
import { buildCountryTerms, buildGroupFees, type StoredField } from "./offer-terms";

const confirmed = (countryCode: string | null, fieldKey: string, value: unknown): StoredField => ({
  countryCode,
  fieldKey,
  value,
  reviewStatus: "confirmed",
});

const base: StoredField[] = [
  confirmed(null, "pricing_model", "retainer"),
  confirmed(null, "rebate_pass_back", { policy: "passed_back", passBackPct: "1" }),
  confirmed("CZ", "cpm.tv", { amount: "99.00", currency: "CZK" }),
  confirmed("CZ", "retainer_monthly", { amount: "230000", currency: "CZK", tiers: null }),
];

describe("buildCountryTerms", () => {
  it("maps confirmed values to decimals", () => {
    const t = buildCountryTerms(base, "CZ", "CZK");
    expect(t.pricingModel).toEqual({ ok: true, value: "retainer" });
    expect(t.cpms.tv.ok && t.cpms.tv.value.toString()).toBe("99");
    expect(t.retainerMonthly.ok && t.retainerMonthly.value.amount.toString()).toBe("230000");
    expect(t.rebate.ok && t.rebate.value.passBackPct?.toString()).toBe("1");
    expect(t.feeScope).toBe("per_country");
  });

  it("a field without a row is not stated", () => {
    expect(buildCountryTerms(base, "CZ", "CZK").cpms.display).toEqual({ ok: false, reason: "not_stated" });
  });

  it("a stored null value is not stated", () => {
    const rows = [...base, confirmed("CZ", "cpm.display", null)];
    expect(buildCountryTerms(rows, "CZ", "CZK").cpms.display).toEqual({ ok: false, reason: "not_stated" });
  });

  it("a pending field does not count until the buyer confirms it", () => {
    const rows: StoredField[] = [...base, { ...confirmed("CZ", "cpm.ooh", { amount: "60", currency: "CZK" }), reviewStatus: "pending" }];
    expect(buildCountryTerms(rows, "CZ", "CZK").cpms.ooh).toEqual({ ok: false, reason: "pending_review" });
  });

  it("a corrected field counts", () => {
    const rows: StoredField[] = [...base, { ...confirmed("CZ", "cpm.ooh", { amount: "60", currency: "CZK" }), reviewStatus: "corrected" }];
    expect(buildCountryTerms(rows, "CZ", "CZK").cpms.ooh.ok).toBe(true);
  });

  it("a CPM in another currency than the country's is flagged as a mismatch", () => {
    const rows = [...base, confirmed("CZ", "cpm.display", { amount: "2.00", currency: "EUR" })];
    expect(buildCountryTerms(rows, "CZ", "CZK").cpms.display).toEqual({ ok: false, reason: "currency_mismatch" });
  });

  it("a country value overrides the group-level value of the same field", () => {
    const rows = [...base, confirmed("CZ", "rebate_pass_back", { policy: "retained", passBackPct: null })];
    expect(buildCountryTerms(rows, "CZ", "CZK").rebate.ok && buildCountryTerms(rows, "CZ", "CZK").rebate).toMatchObject({
      value: { policy: "retained" },
    });
  });

  it("a fee stated only at group level puts the remuneration at group level", () => {
    const rows = [
      confirmed(null, "pricing_model", "retainer"),
      confirmed(null, "retainer_monthly", { amount: "50000", currency: "EUR", tiers: null }),
    ];
    expect(buildCountryTerms(rows, "CZ", "CZK").feeScope).toBe("group");
  });

  it("rejects a stored value with a bad shape instead of guessing", () => {
    const rows = [...base, confirmed("CZ", "cpm.display", { amount: 2.5, currency: "CZK" })];
    expect(() => buildCountryTerms(rows, "CZ", "CZK")).toThrow(/cpm\.display/);
  });
});

describe("buildGroupFees", () => {
  it("returns group-level fixed fees and retainers with their availability", () => {
    const rows: StoredField[] = [
      confirmed(null, "retainer_monthly", { amount: "50000", currency: "EUR", tiers: null }),
      { ...confirmed(null, "fixed_fee_annual", { amount: "10000", currency: "EUR", tiers: null }), reviewStatus: "pending" },
      confirmed("CZ", "fixed_fee_annual", { amount: "1", currency: "CZK", tiers: null }),
    ];
    const fees = buildGroupFees(rows);
    expect(fees.map((f) => [f.kind, f.fee.ok])).toEqual([
      ["fixed_fee_annual", false],
      ["retainer_monthly", true],
    ]);
  });
});
