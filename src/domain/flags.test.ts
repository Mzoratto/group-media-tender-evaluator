import { describe, expect, it } from "vitest";
import { computeFlags, type FlagField } from "./flags";

const terms = { requestedPaymentDays: 60, maxNoticeDays: 90, auditRightsRequired: true };

/** A complete, unremarkable offer: no flag at all. */
const clean: Record<string, unknown> = {
  rebate_pass_back: { policy: "passed_back", passBackPct: "1" },
  payment_days: 60,
  termination: { noticeDays: 90, autoRenewal: false, autoRenewalTermMonths: null },
  audit_rights: true,
  ip_ownership: { creative: "client", data: "client" },
};

function fields(overrides: Record<string, unknown | undefined> = {}): FlagField[] {
  const values = { ...clean, ...overrides };
  return Object.entries(values)
    .filter(([, v]) => v !== undefined)
    .map(([fieldKey, value]) => ({
      id: `id-${fieldKey}`,
      fieldKey,
      countryCode: null,
      value,
      sourceQuote: value === null ? null : `quote for ${fieldKey}`,
      sourceLocation: value === null ? null : "p. 1",
    }));
}

const types = (f: FlagField[], t = terms) => computeFlags(f, t).map((x) => x.type);

describe("computeFlags", () => {
  it("raises nothing for an offer that meets every requested term", () => {
    expect(types(fields())).toEqual([]);
  });

  it("flags retained and undisclosed rebates, and a rebate policy that is not stated", () => {
    expect(types(fields({ rebate_pass_back: { policy: "retained", passBackPct: null } }))).toEqual(["retained_rebate"]);
    expect(types(fields({ rebate_pass_back: { policy: "undisclosed", passBackPct: null } }))).toEqual(["undisclosed_rebate"]);
    expect(types(fields({ rebate_pass_back: null }))).toEqual(["undisclosed_rebate"]);
    expect(types(fields({ rebate_pass_back: undefined }))).toEqual(["undisclosed_rebate"]);
    expect(types(fields({ rebate_pass_back: { policy: "none", passBackPct: null } }))).toEqual([]);
  });

  it("flags missing audit rights only when the tender requires them", () => {
    expect(types(fields({ audit_rights: false }))).toEqual(["missing_audit_rights"]);
    expect(types(fields({ audit_rights: null }))).toEqual(["missing_audit_rights"]);
    expect(types(fields({ audit_rights: null }), { ...terms, auditRightsRequired: false })).toEqual([]);
  });

  it("flags auto-renewal and a notice period above the maximum, not at it", () => {
    expect(types(fields({ termination: { noticeDays: 90, autoRenewal: true, autoRenewalTermMonths: 12 } }))).toEqual(["auto_renewal"]);
    expect(types(fields({ termination: { noticeDays: 91, autoRenewal: false, autoRenewalTermMonths: null } }))).toEqual(["notice_too_long"]);
    expect(types(fields({ termination: { noticeDays: null, autoRenewal: false, autoRenewalTermMonths: null } }))).toEqual([]);
  });

  it("flags ownership mentioned but left open as unclear, and unstated ownership as an open question", () => {
    expect(types(fields({ ip_ownership: { creative: "client", data: "unclear" } }))).toEqual(["unclear_ip_ownership"]);
    expect(types(fields({ ip_ownership: null }))).toEqual(["unclear_ip_ownership"]);
    expect(types(fields({ ip_ownership: { creative: "client", data: "client" } }))).toEqual([]);
  });

  it("flags ownership stated as the agency's or shared as a term to negotiate, with the passage", () => {
    // Oltenvia (seeded case): "Creative work belongs to the client; campaign data is shared between the client and the agency."
    const [shared] = computeFlags(fields({ ip_ownership: { creative: "client", data: "shared" } }), terms);
    expect(shared).toMatchObject({ type: "ownership_not_client", kind: "term", detail: "Campaign data is shared between the client and the agency" });
    expect(shared.quote).not.toBeNull();
    expect(computeFlags(fields({ ip_ownership: { creative: "agency", data: "shared" } }), terms).map((f) => f.detail)).toEqual([
      "Creative work is owned by the agency; campaign data is shared between the client and the agency",
    ]);
    // Both at once: one part left open, the other the agency's.
    expect(types(fields({ ip_ownership: { creative: "unclear", data: "agency" } }))).toEqual(["unclear_ip_ownership", "ownership_not_client"]);
  });

  it("flags payment terms shorter than requested, not equal; not stated is an open question", () => {
    expect(types(fields({ payment_days: 59 }))).toEqual(["payment_terms_worse"]);
    expect(types(fields({ payment_days: 60 }))).toEqual([]);
    expect(types(fields({ payment_days: null }))).toEqual(["payment_terms_not_stated"]);
  });

  it("carries the source field, its quote and a plain-words detail", () => {
    const [flag] = computeFlags(fields({ termination: { noticeDays: 120, autoRenewal: false, autoRenewalTermMonths: null } }), terms);
    expect(flag).toEqual({
      type: "notice_too_long",
      kind: "term",
      countryCode: null,
      sourceFieldId: "id-termination",
      quote: "quote for termination",
      location: "p. 1",
      detail: "120 days' notice; the tender allows at most 90 days",
    });
  });

  it("marks flags from missing items with no quote", () => {
    const [flag] = computeFlags(fields({ payment_days: null }), terms);
    expect(flag).toMatchObject({ kind: "open_question", quote: null, location: null, detail: "The offer does not state payment terms" });
  });
});
