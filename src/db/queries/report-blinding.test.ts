import { describe, expect, it } from "vitest";
import { makeBlinder } from "@/domain/blinding";
import { blindReport } from "./report-blinding";
import type { Report } from "./report";

const report = {
  scope: { period: null, country: null, today: "2026-11-28" },
  contracts: [],
  baseline: [
    { tenderId: "t1", reference: "T1", title: "One", baselineLabel: "Award to Acme Media", approval: null, saving: null },
    { tenderId: "t2", reference: "T2", title: "Two", baselineLabel: "Award to Acme Media", approval: null, saving: null },
  ],
  negotiation: [{ tenderId: "t1", reference: "T1", offerId: "o1", agencyName: "Acme Media", lastConfirmedOn: "2026-11-01", saving: null }],
  inProgress: [{ tenderId: "t1", reference: "T1", title: "One", statusLabel: "Negotiating with Acme", countries: ["CZ"] }],
} as unknown as Report;

describe("blindReport", () => {
  const blinders = new Map([["t1", makeBlinder([{ offerId: "o1", agencyName: "Acme Media", receivedOn: "2026-10-01" }])]]);

  it("blinds the rows of a blinded tender only", () => {
    const out = blindReport(report, blinders);
    expect(out.baseline[0].baselineLabel).toBe("Award to Bidder A");
    expect(out.baseline[1].baselineLabel).toBe("Award to Acme Media");
    expect(out.negotiation[0].agencyName).toBe("Bidder A");
    expect(out.inProgress[0].statusLabel).toBe("Negotiating with Bidder A");
    expect(JSON.stringify(out.negotiation)).not.toMatch(/acme/i);
  });

  it("returns the report unchanged without blinders", () => {
    expect(blindReport(report, new Map())).toBe(report);
  });
});
