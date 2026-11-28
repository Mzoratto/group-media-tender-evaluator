import { describe, expect, it } from "vitest";
import { activeContracts, baselineSaving, noticeWindowCounts, parsePeriod, quarterOf, spendByCategory, spendByCountry, spendTotal, type ReportContract, type TenderForReport } from "./report";

const contract = (over: Partial<ReportContract>): ReportContract => ({
  id: "c",
  supplier: "S",
  countryCode: "CZ",
  category: "creative",
  annualValue: "2500000.00",
  currency: "CZK",
  fxRatePerEur: "25.000000",
  fxDate: "2026-11-01",
  startDate: "2026-01-01",
  endDate: "2026-12-31",
  noticeDays: 60,
  autoRenewal: false,
  renewalTermMonths: null,
  archived: false,
  ...over,
});

describe("parsePeriod", () => {
  it("reads months, quarters and explicit ranges", () => {
    expect(parsePeriod({ period: "2026-11" })).toEqual({ ok: true, value: { from: "2026-11-01", to: "2026-11-30", label: "November 2026" } });
    expect(parsePeriod({ period: "2028-02" })).toMatchObject({ ok: true, value: { to: "2028-02-29" } });
    expect(parsePeriod({ period: "2026-Q4" })).toEqual({ ok: true, value: { from: "2026-10-01", to: "2026-12-31", label: "Q4 2026" } });
    expect(parsePeriod({ from: "2026-02-01", to: "2026-03-15" })).toMatchObject({ ok: true, value: { from: "2026-02-01", to: "2026-03-15" } });
  });

  it("refuses what is not a period", () => {
    expect(parsePeriod({ period: "2026-13" }).ok).toBe(false);
    expect(parsePeriod({ period: "2026-Q5" }).ok).toBe(false);
    expect(parsePeriod({ from: "2026-03-01", to: "2026-02-01" })).toEqual({ ok: false, error: "The period ends before it starts." });
    expect(parsePeriod({}).ok).toBe(false);
  });

  it("names the quarter of a date", () => {
    expect(quarterOf("2026-11-28")).toBe("2026-Q4");
    expect(quarterOf("2027-01-01")).toBe("2027-Q1");
  });
});

describe("activeContracts", () => {
  it("keeps contracts running at any point in the period, never archived ones", () => {
    const list = [
      contract({ id: "before", endDate: "2026-09-30" }),
      contract({ id: "overlaps-start", startDate: "2026-01-01", endDate: "2026-10-01" }),
      contract({ id: "inside", startDate: "2026-10-15", endDate: "2026-11-15" }),
      contract({ id: "after", startDate: "2027-01-01", endDate: "2027-12-31" }),
      contract({ id: "archived", archived: true }),
    ];
    expect(activeContracts(list, "2026-10-01", "2026-12-31").map((c) => c.id)).toEqual(["overlaps-start", "inside"]);
  });
});

describe("spend", () => {
  const list = [
    contract({ id: "a", countryCode: "PL", currency: "PLN", annualValue: "430000.00", fxRatePerEur: "4.300000", category: "media_buying" }),
    contract({ id: "b", countryCode: "CZ", currency: "CZK", annualValue: "2500000.00", fxRatePerEur: "25.000000", category: "media_buying" }),
    contract({ id: "c", countryCode: "CZ", currency: "CZK", annualValue: "1000000.00", fxRatePerEur: "20.000000", category: "creative" }),
    contract({ id: "d", countryCode: "SK", currency: "EUR", annualValue: "50000.00", fxRatePerEur: "1.000000", category: "creative" }),
  ];

  it("sums by country at each contract's own rate, in local currency and EUR, in the plan's country order", () => {
    const rows = spendByCountry(list);
    expect(rows.map((r) => [r.key, r.count, r.eur.toFixed(2), r.local.map((l) => `${l.amount.toFixed(2)} ${l.currency}`)])).toEqual([
      ["CZ", 2, "150000.00", ["3500000.00 CZK"]],
      ["SK", 1, "50000.00", ["50000.00 EUR"]],
      ["PL", 1, "100000.00", ["430000.00 PLN"]],
    ]);
    expect(spendTotal(rows)).toMatchObject({ count: 4 });
    expect(spendTotal(rows).eur.toFixed(2)).toBe("300000.00");
  });

  it("sums by category, largest first, keeping each currency apart", () => {
    const rows = spendByCategory(list);
    expect(rows.map((r) => [r.label, r.eur.toFixed(2), r.local.map((l) => l.currency)])).toEqual([
      ["Media buying", "200000.00", ["PLN", "CZK"]],
      ["Creative", "100000.00", ["CZK", "EUR"]],
    ]);
  });

  it("is empty for no contracts", () => {
    expect(spendByCountry([])).toEqual([]);
    expect(spendTotal([]).eur.toFixed(2)).toBe("0.00");
  });
});

describe("baselineSaving", () => {
  const tender: TenderForReport = {
    tenderId: "t",
    reference: "DEMO-2027-01",
    title: "T",
    statusLabel: "Award approved",
    countries: ["CZ"],
    baselineEur: "10600000.00",
    baselineLabel: "2026 rates on the 2027 plan",
    approval: { current: true, optionLabel: "Best mix", totalEur: "9807228.82", approvedOn: "2026-11-20", approvedByName: "Ana Popescu" },
  };

  it("counts only an approved, current award: baseline − approved total, and its share of the baseline", () => {
    const s = baselineSaving(tender);
    expect(s.ok && [s.savingEur.toFixed(2), s.savingPct.toFixed(2)]).toEqual(["792771.18", "7.48"]);
  });

  it("says why there is no figure instead of estimating one", () => {
    expect(baselineSaving({ ...tender, approval: null })).toEqual({ ok: false, reason: "Insufficient data: no approved award yet." });
    expect(baselineSaving({ ...tender, approval: { ...tender.approval!, current: false } }).ok).toBe(false);
    expect(baselineSaving({ ...tender, approval: { ...tender.approval!, totalEur: null } }).ok).toBe(false);
    expect(baselineSaving({ ...tender, baselineEur: null })).toEqual({ ok: false, reason: "Insufficient data: no savings baseline set for this tender." });
  });

  it("shows a negative saving when the award costs more than the baseline", () => {
    const s = baselineSaving({ ...tender, approval: { ...tender.approval!, totalEur: "11000000.00" } });
    expect(s.ok && s.savingEur.toFixed(2)).toBe("-400000.00");
  });
});

describe("noticeWindowCounts", () => {
  it("counts the contracts not archived per notice window, as the tracker does", () => {
    const today = "2026-11-28";
    const list = [
      contract({ id: "passed", endDate: "2027-01-01", noticeDays: 90 }),
      contract({ id: "soon", endDate: "2027-02-01", noticeDays: 30 }),
      contract({ id: "later", endDate: "2028-06-30", noticeDays: 30 }),
      contract({ id: "gone", archived: true }),
    ];
    expect(noticeWindowCounts(list, today)).toEqual({ passed: 1, within_90: 1, within_180: 0, later: 1 });
  });
});
