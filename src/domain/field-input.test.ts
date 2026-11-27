import { describe, expect, it } from "vitest";
import { fieldFormDefaults, parseCorrection } from "./field-input";

const ctx = { currency: "CZK" as const };
const reason = "Checked against the offer";

describe("parseCorrection", () => {
  it("requires a reason", () => {
    expect(parseCorrection("payment_days", { days: "45", reason: "  " }, ctx)).toEqual({
      ok: false,
      errors: { reason: "Say why the value is corrected (3 to 500 characters)." },
    });
  });

  it("needs a reason of 3 to 500 characters", () => {
    expect(parseCorrection("payment_days", { days: "45", reason: "ok" }, ctx)).toMatchObject({ ok: false, errors: { reason: expect.any(String) } });
    expect(parseCorrection("payment_days", { days: "45", reason: "x".repeat(501) }, ctx)).toMatchObject({ ok: false, errors: { reason: expect.any(String) } });
    expect(parseCorrection("payment_days", { days: "45", reason: "per e-mail" }, ctx).ok).toBe(true);
  });

  it("accepts 'not stated' for any field", () => {
    expect(parseCorrection("audit_rights", { notStated: "on", reason: "Clause 9 is about something else" }, ctx)).toEqual({
      ok: true,
      value: { value: null, reason: "Clause 9 is about something else" },
    });
  });

  it("parses a CPM in the country's currency, with a decimal comma", () => {
    expect(parseCorrection("cpm.tv", { amount: "91,5", reason }, ctx)).toEqual({
      ok: true,
      value: { value: { amount: "91.50", currency: "CZK" }, reason },
    });
    expect(parseCorrection("cpm.tv", { amount: "-1", reason }, ctx).ok).toBe(false);
  });

  it("parses payment days and termination", () => {
    expect(parseCorrection("payment_days", { days: "45", reason }, ctx)).toMatchObject({ ok: true, value: { value: 45 } });
    expect(parseCorrection("payment_days", { days: "4.5", reason }, ctx)).toMatchObject({ ok: false, errors: { days: expect.any(String) } });
    expect(parseCorrection("termination", { noticeDays: "", autoRenewal: "yes", autoRenewalTermMonths: "12", reason }, ctx)).toMatchObject({
      ok: true,
      value: { value: { noticeDays: null, autoRenewal: true, autoRenewalTermMonths: 12 } },
    });
  });

  it("parses commission bands written as lines; the last band is 'above'", () => {
    expect(parseCorrection("commission", { mode: "whole_volume", bands: "4.5% up to 25000000\n3% above", reason }, ctx)).toEqual({
      ok: true,
      value: {
        value: {
          mode: "whole_volume",
          tiers: [
            { upTo: "25000000", ratePct: "4.5" },
            { upTo: null, ratePct: "3" },
          ],
        },
        reason,
      },
    });
    expect(parseCorrection("commission", { mode: "marginal", bands: "4.5% up to 25000000", reason }, ctx)).toMatchObject({
      ok: false,
      errors: { bands: expect.stringContaining("above") },
    });
  });

  it("parses rate cards and lists line by line", () => {
    expect(parseCorrection("rate_card", { lines: "Planner: 650 EUR\nBuyer: 2200 PLN", reason }, ctx)).toMatchObject({
      ok: true,
      value: {
        value: [
          { role: "Planner", dayRate: "650", currency: "EUR" },
          { role: "Buyer", dayRate: "2200", currency: "PLN" },
        ],
      },
    });
    expect(parseCorrection("proposed_team", { lines: "Lead\n\n Buyer ", reason }, ctx)).toMatchObject({
      ok: true,
      value: { value: ["Lead", "Buyer"] },
    });
  });

  it("keeps a fee's volume tiers and lets them be corrected as lines", () => {
    const tiered = {
      amount: "500000",
      currency: "CZK",
      tiers: [
        { upToMedia: "20000000", amount: "500000" },
        { upToMedia: null, amount: "650000" },
      ],
    };
    // Unchanged form: the tiers survive the round trip.
    expect(parseCorrection("fixed_fee_annual", { ...fieldFormDefaults("fixed_fee_annual", tiered), reason }, ctx)).toEqual({
      ok: true,
      value: { value: { ...tiered, amount: "500000.00" }, reason },
    });
    // Edited tier lines replace the tiers.
    expect(
      parseCorrection("fixed_fee_annual", { amount: "500000", tiers: "480000 up to 20000000\n640000 above", reason }, ctx),
    ).toMatchObject({
      ok: true,
      value: {
        value: {
          tiers: [
            { upToMedia: "20000000", amount: "480000" },
            { upToMedia: null, amount: "640000" },
          ],
        },
      },
    });
    // Empty tier lines mean a flat fee; malformed lines are refused, not dropped.
    expect(parseCorrection("retainer_monthly", { amount: "230000", tiers: "", reason }, ctx)).toMatchObject({
      ok: true,
      value: { value: { tiers: null } },
    });
    expect(parseCorrection("retainer_monthly", { amount: "230000", tiers: "480000 up to", reason }, ctx)).toMatchObject({
      ok: false,
      errors: { tiers: expect.any(String) },
    });
  });
});

describe("fieldFormDefaults", () => {
  it("round-trips: the defaults of a value parse back to the same value", () => {
    const value = { mode: "marginal", tiers: [{ upTo: "25000000", ratePct: "4.5" }, { upTo: null, ratePct: "3.0" }] };
    const parsed = parseCorrection("commission", { ...fieldFormDefaults("commission", value), reason }, ctx);
    expect(parsed).toEqual({ ok: true, value: { value, reason } });
  });
});
