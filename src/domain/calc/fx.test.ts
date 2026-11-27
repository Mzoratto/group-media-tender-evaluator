import { describe, expect, it } from "vitest";
import { toEur } from "./fx";
import { dec, sum } from "./money";
import type { Currency, FxRate } from "./types";

const rate = (currency: Currency, ratePerEur: string): FxRate => ({
  currency,
  ratePerEur: dec(ratePerEur),
  date: "2026-11-26",
  source: "Fictional demo rate",
});

describe("toEur: EUR = local amount / rate (local units per 1 EUR)", () => {
  it("CZK", () => {
    const r = toEur(dec("9796800"), rate("CZK", "25.00"));
    expect(r.eur.toString()).toBe("391872");
    expect(r.formula).toBe("9,796,800.00 CZK / 25.00 CZK per EUR = 391,872.00 EUR");
  });

  it("PLN", () => {
    const r = toEur(dec("12900000"), rate("PLN", "4.30"));
    expect(r.eur.toString()).toBe("3000000");
    expect(r.formula).toBe("12,900,000.00 PLN / 4.30 PLN per EUR = 3,000,000.00 EUR");
  });

  it("RON", () => {
    const r = toEur(dec("1896000"), rate("RON", "5.0000"));
    expect(r.eur.toString()).toBe("379200");
    expect(r.formula).toBe("1,896,000.00 RON / 5.00 RON per EUR = 379,200.00 EUR");
  });

  it("EUR needs no conversion and says so", () => {
    const r = toEur(dec("1200000"), rate("EUR", "1"));
    expect(r.eur.toString()).toBe("1200000");
    expect(r.formula).toBe("1,200,000.00 EUR (no conversion)");
  });

  it("keeps full precision until display: 100 PLN / 4.3 is not rounded in the value", () => {
    const r = toEur(dec("100"), rate("PLN", "4.3"));
    expect(r.eur.toFixed(10)).toBe("23.2558139535");
    expect(r.formula).toBe("100.00 PLN / 4.30 PLN per EUR = 23.26 EUR");
  });

  it("shows a rate with more decimals as entered", () => {
    expect(toEur(dec("1000"), rate("RON", "4.97735")).formula).toContain("4.97735 RON per EUR");
  });

  it("rejects a rate of zero or below", () => {
    expect(() => toEur(dec("1"), rate("CZK", "0"))).toThrow(/rate/i);
  });
});

describe("sum: decimal money never drifts like floats", () => {
  it("ten times 0.10 is exactly 1.00", () => {
    expect(sum(Array.from({ length: 10 }, () => dec("0.10"))).toString()).toBe("1");
  });
});
