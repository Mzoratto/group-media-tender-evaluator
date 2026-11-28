import { describe, expect, it } from "vitest";
import { contractEur, contractTimeline, validateContractInput, type RawContractForm } from "./contracts";

const today = "2026-11-28";

const valid: RawContractForm = {
  supplier: "  Brindlequay   Creative ",
  countryCode: "CZ",
  category: "creative",
  annualValue: "6 800 000,5",
  fxRate: "25",
  fxDate: "2026-11-20",
  startDate: "2025-02-10",
  endDate: "2027-02-09",
  noticeDays: "60",
  autoRenewal: false,
  renewalTermMonths: "",
};

describe("contractTimeline", () => {
  it("states the consequence of a passed deadline on a contract that renews automatically", () => {
    // Deadline 21 days ago: end date = deadline + 90 days of notice.
    const t = contractTimeline({ endDate: "2027-01-07", noticeDays: 90, autoRenewal: true, renewalTermMonths: 12 }, today);
    expect(t.deadline).toBe("2026-10-09");
    expect(t.daysToDeadline).toBe(-50);
    const passed21 = contractTimeline({ endDate: "2027-02-05", noticeDays: 90, autoRenewal: true, renewalTermMonths: 12 }, today);
    expect(passed21.bucket).toBe("passed");
    expect(passed21.renewsOn).toBe("2027-02-06");
    expect(passed21.summary).toBe("Notice deadline passed 21 days ago · renews automatically on 6 Feb 2027 for 12 months");
  });

  it("says a contract without automatic renewal simply ends", () => {
    const t = contractTimeline({ endDate: "2027-02-08", noticeDays: 60, autoRenewal: false, renewalTermMonths: null }, today);
    expect(t.bucket).toBe("within_90");
    expect(t.renewsOn).toBeNull();
    expect(t.summary).toBe("Notice deadline 10 Dec 2026, in 12 days · ends on 8 Feb 2027");
  });

  it("names the condition while notice can still be given", () => {
    const t = contractTimeline({ endDate: "2027-01-27", noticeDays: 60, autoRenewal: true, renewalTermMonths: 1 }, today);
    expect(t.summary).toBe("Notice deadline is today · renews automatically on 28 Jan 2027 for 1 month unless notice is given by then");
    expect(t.bucket).toBe("within_90");
  });
});

describe("validateContractInput", () => {
  it("normalises a valid contract and takes the currency from the country", () => {
    const r = validateContractInput(valid, today);
    expect(r).toEqual({
      ok: true,
      value: {
        supplier: "Brindlequay Creative",
        countryCode: "CZ",
        category: "creative",
        annualValue: "6800000.50",
        currency: "CZK",
        fxRatePerEur: "25.000000",
        fxDate: "2026-11-20",
        startDate: "2025-02-10",
        endDate: "2027-02-09",
        noticeDays: 60,
        autoRenewal: false,
        renewalTermMonths: null,
      },
    });
  });

  it("needs no rate in a EUR country", () => {
    const r = validateContractInput({ ...valid, countryCode: "SK", fxRate: "", fxDate: "" }, today);
    expect(r.ok && r.value.currency).toBe("EUR");
    expect(r.ok && r.value.fxRatePerEur).toBe("1.000000");
  });

  it("names every field that needs attention", () => {
    const r = validateContractInput(
      {
        supplier: "X",
        countryCode: "DE",
        category: "catering",
        annualValue: "0",
        fxRate: "",
        fxDate: "",
        startDate: "2027-02-10",
        endDate: "2027-02-10",
        noticeDays: "366",
        autoRenewal: true,
        renewalTermMonths: "0",
      },
      today,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["annualValue", "category", "countryCode", "endDate", "noticeDays", "renewalTermMonths", "supplier"]);
  });

  it("refuses a future rate date and an end date before the start", () => {
    const r = validateContractInput({ ...valid, fxDate: "2026-11-29", endDate: "2025-01-01" }, today);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual({ fxDate: "The rate date cannot be in the future.", endDate: "The end date must be after the start date." });
  });

  it("asks for a renewal term only when the contract renews automatically", () => {
    expect(validateContractInput({ ...valid, autoRenewal: true, renewalTermMonths: "" }, today).ok).toBe(false);
    const r = validateContractInput({ ...valid, autoRenewal: false, renewalTermMonths: "12" }, today);
    expect(r.ok && r.value.renewalTermMonths).toBeNull();
  });
});

describe("contractEur", () => {
  it("converts at the stored rate and shows the formula", () => {
    const c = contractEur("6800000.00", "CZK", "25.000000", "2026-11-20");
    expect(c.eur.toFixed(2)).toBe("272000.00");
    expect(c.formula).toContain("CZK per EUR");
  });
});
