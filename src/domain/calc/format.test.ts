import { describe, expect, it } from "vitest";
import { formatDecimal, formatMoney, formatPct, formatRate } from "./format";
import { dec } from "./money";

describe("format (display rounding only)", () => {
  it("rounds half up and groups thousands", () => {
    expect(formatDecimal(dec("1234567.125"), 2)).toBe("1,234,567.13");
    expect(formatDecimal(dec("-1234.5"), 0)).toBe("-1,235");
    expect(formatDecimal(dec("999.995"), 2)).toBe("1,000.00");
  });

  it("formats money with its currency code", () => {
    expect(formatMoney(dec("391872"), "EUR")).toBe("391,872.00 EUR");
  });

  it("formats percentages to one decimal by default", () => {
    expect(formatPct(dec("4.5"))).toBe("4.5%");
    expect(formatPct(dec("-5.024"))).toBe("-5.0%");
  });

  it("formats rates with at least two and at most six decimals", () => {
    expect(formatRate(dec("25"))).toBe("25.00");
    expect(formatRate(dec("4.3"))).toBe("4.30");
    expect(formatRate(dec("4.977351"))).toBe("4.977351");
  });
});
