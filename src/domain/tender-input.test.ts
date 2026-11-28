import { describe, expect, it } from "vitest";
import { STANDARD_CRITERIA } from "./criteria-template";
import { nextReference, readTenderForm, validateTenderInput, type RawTenderForm } from "./tender-input";

const TODAY = "2026-11-28";
const split = { tv: "40", online_video: "20", display: "10", paid_social: "20", ooh: "10" };

/** A small valid RFQ for Czech Republic and Slovakia (CZK needs a rate; Slovakia uses EUR). */
function raw(overrides: Partial<RawTenderForm> = {}): RawTenderForm {
  return {
    reference: "DEMO-2027-02",
    title: "Media buying for the Czech and Slovak spring campaign",
    type: "rfq",
    category: "media_buying",
    contractMonths: "12",
    paymentDays: "60",
    noticeDays: "90",
    auditRights: true,
    baselineEur: "1500000",
    baselineLabel: "2026 contracted rates applied to the 2027 plan",
    criteriaFixedOn: TODAY,
    countries: [
      { code: "CZ", budget: "20000000", split },
      { code: "SK", budget: "800000", split },
    ],
    fx: { CZK: { rate: "25", date: TODAY, source: "Fictional demo rate" } },
    criteria: STANDARD_CRITERIA.map((c) => ({ id: "", name: c.name, description: c.description, kind: c.kind, method: c.method, weight: String(c.weight) })),
    ...overrides,
  };
}

const errorsOf = (r: RawTenderForm) => {
  const result = validateTenderInput(r, TODAY);
  return result.ok ? {} : result.errors;
};

describe("validateTenderInput", () => {
  it("accepts a complete tender and normalises its values", () => {
    const result = validateTenderInput(raw(), TODAY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.countries).toEqual([
      { code: "CZ", currency: "CZK", budget: "20000000.00", split: { tv: "40.00", online_video: "20.00", display: "10.00", paid_social: "20.00", ooh: "10.00" } },
      { code: "SK", currency: "EUR", budget: "800000.00", split: { tv: "40.00", online_video: "20.00", display: "10.00", paid_social: "20.00", ooh: "10.00" } },
    ]);
    expect(result.value.fx).toEqual([{ currency: "CZK", ratePerEur: "25.000000", rateDate: TODAY, sourceLabel: "Fictional demo rate" }]);
    expect(result.value.criteria.map((c) => c.weight)).toEqual([40, 10, 20, 15, 15]);
    expect(result.value).toMatchObject({ requestedPaymentDays: 60, maxNoticeDays: 90, auditRightsRequired: true, savingsBaselineEur: "1500000.00" });
  });

  it("refuses a channel split that does not sum to 100, per country", () => {
    const errors = errorsOf(raw({ countries: [{ code: "CZ", budget: "20000000", split: { ...split, tv: "45" } }] }));
    expect(errors["split.CZ"]).toBe("The channel split must sum to 100; it sums to 105.00.");
  });

  it("refuses weights that do not sum to 100", () => {
    const criteria = raw().criteria.map((c, i) => (i === 0 ? { ...c, weight: "35" } : c));
    expect(errorsOf(raw({ criteria })).criteria).toBe("The weights must sum to 100; they sum to 95.");
  });

  it("refuses two price criteria, and a price criterion that is not commercial", () => {
    const two = raw().criteria.map((c, i) => (i === 1 ? { ...c, method: "price_formula" } : c));
    expect(errorsOf(raw({ criteria: two })).criteria).toBe("Exactly one criterion is scored by the price formula; 2 are.");
    const quality = raw().criteria.map((c, i) => (i === 0 ? { ...c, kind: "quality" } : c));
    expect(errorsOf(raw({ criteria: quality })).criteria).toBe("The price criterion must be commercial.");
  });

  it("needs a rate for each non-EUR currency in scope", () => {
    expect(errorsOf(raw({ fx: {} }))["fx.CZK.rate"]).toBe("Enter a CZK rate per EUR greater than 0, with up to 6 decimals.");
    // Slovakia alone uses EUR: no rate needed.
    expect(validateTenderInput(raw({ countries: [{ code: "SK", budget: "800000", split }], fx: {} }), TODAY).ok).toBe(true);
  });

  it("checks the reference format, the criteria date and duplicate criterion names", () => {
    expect(errorsOf(raw({ reference: "TENDER-1" })).reference).toBe("Enter a reference as DEMO-YYYY-NN, for example DEMO-2027-02.");
    expect(errorsOf(raw({ criteriaFixedOn: "2026-11-29" })).criteriaFixedOn).toBe("Criteria cannot be fixed on a future date.");
    const dup = raw().criteria.map((c, i) => (i === 2 ? { ...c, name: "commercial terms" } : c));
    expect(errorsOf(raw({ criteria: dup }))["criteria.2.name"]).toBe("Each criterion needs its own name.");
  });
});

describe("readTenderForm", () => {
  it("reads only the ticked countries, the rates they need and the criteria rows in order; there is no sample flag", () => {
    const form = new FormData();
    for (const [k, v] of Object.entries({ reference: "demo-2027-02 ", title: "T", type: "rfp", auditRights: "yes", isSample: "true" })) form.set(k, v);
    form.append("countries", "PL");
    form.set("budget.PL", "100");
    form.set("budget.CZ", "999");
    form.set("fx.PLN.rate", "4.3");
    form.set("criteria.0.name", "Price");
    form.set("criteria.0.weight", "100");
    form.set("criteria.1.name", "Team");
    const read = readTenderForm(form);
    expect(read.reference).toBe("DEMO-2027-02");
    expect(read.countries.map((c) => [c.code, c.budget])).toEqual([["PL", "100"]]);
    expect(Object.keys(read.fx)).toEqual(["PLN"]);
    expect(read.criteria.map((c) => c.name)).toEqual(["Price", "Team"]);
    expect(read.auditRights).toBe(true);
    expect("isSample" in read).toBe(false);
  });
});

describe("nextReference", () => {
  it("suggests the next free number in the year", () => {
    expect(nextReference(["DEMO-2027-00", "DEMO-2027-01"], 2027)).toBe("DEMO-2027-02");
    expect(nextReference(["DEMO-2027-01"], 2028)).toBe("DEMO-2028-01");
  });
});
