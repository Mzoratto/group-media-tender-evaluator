import { describe, expect, it } from "vitest";
import { renderBrief, type BriefInput } from "./brief-template";
import { STANDARD_CRITERIA } from "./criteria-template";

const split = { tv: "40.00", online_video: "20.00", display: "10.00", paid_social: "20.00", ooh: "10.00" };
const tender: BriefInput = {
  reference: "DEMO-2027-02",
  title: "Czech and Slovak spring campaign",
  category: "media_buying",
  contractMonths: 12,
  requestedPaymentDays: 60,
  maxNoticeDays: 90,
  auditRightsRequired: true,
  countries: [
    { code: "CZ", currency: "CZK", budget: "20000000.00", split },
    { code: "SK", currency: "EUR", budget: "800000.00", split: { ...split, tv: "35.00", ooh: "15.00" } },
  ],
  criteria: STANDARD_CRITERIA.map(({ name, description, kind, method, weight }) => ({ name, description, kind, method, weight })),
};

describe("renderBrief (D9)", () => {
  const rfq = renderBrief(tender, "rfq");

  it("lists every country with its currency, budget and channel split", () => {
    expect(rfq).toContain("| Czech Republic | CZK | 20,000,000.00 CZK | 40% | 20% | 10% | 20% | 10% |");
    expect(rfq).toContain("| Slovakia | EUR | 800,000.00 EUR | 35% | 20% | 10% | 20% | 15% |");
  });

  it("states every criterion with its weight, and the requested terms", () => {
    for (const c of STANDARD_CRITERIA) expect(rfq).toContain(`| ${c.name} |`);
    expect(rfq).toContain("| Price | Commercial | Price formula: 5 × lowest complete total ÷ your total | 40% |");
    expect(rfq).toContain("- Payment terms: 60 days from the invoice date.");
    expect(rfq).toContain("- Notice period: at most 90 days.");
    expect(rfq).toContain("- Audit rights: required");
  });

  it("asks for the offer in the structure the extraction reads, per country in scope", () => {
    expect(rfq).toContain("- Rebates");
    expect(rfq).toContain("- CPM: out-of-home");
    expect(rfq).toContain("For each country in scope (CZ, SK), in its currency:");
  });

  it("differs by kind: an RFQ asks for a quotation, a pitch brief for a presentation", () => {
    const pitch = renderBrief(tender, "pitch_brief");
    expect(rfq).toMatch(/^# Request for quotation: /);
    expect(rfq).toContain("## Quotation");
    expect(rfq).not.toContain("## The pitch");
    expect(pitch).toMatch(/^# Agency pitch brief: /);
    expect(pitch).toContain("## The pitch");
    expect(pitch).not.toContain("## Quotation");
    expect(renderBrief(tender, "rfp")).toContain("## Proposal");
  });

  it("says the data are fictional", () => {
    expect(rfq).toContain("Demo with fictional data");
  });
});
