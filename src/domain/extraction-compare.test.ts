import { describe, expect, it } from "vitest";
import { compareFields, compareFlags, matchValue, rebateFinding, paymentFinding, sameValue } from "./extraction-compare";

const key = (k: string, countryCode: string | null, value: unknown) => ({ key: k, countryCode, value });
const live = (k: string, countryCode: string | null, value: unknown, verification: "verified" | "unverified" | "not_stated" = "verified") => ({
  key: k,
  countryCode,
  value,
  verification,
});

describe("sameValue", () => {
  it("compares decimals as numbers and lists in any order, text exactly", () => {
    expect(sameValue({ amount: "90.00", currency: "CZK" }, { amount: "90", currency: "CZK" })).toBe(true);
    expect(sameValue({ amount: "90.00", currency: "CZK" }, { amount: "90.5", currency: "CZK" })).toBe(false);
    expect(sameValue(["Research", "Creative production"], ["Creative production", "Research"])).toBe(true);
    expect(sameValue(["Research", "Creative production"], ["creative production", "Research"])).toBe(false);
    expect(sameValue(["Research"], ["Research", "Ad serving"])).toBe(false);
    expect(sameValue({ mode: "marginal", tiers: [{ upTo: "25000000", ratePct: "4.5" }, { upTo: null, ratePct: "3" }] }, { mode: "marginal", tiers: [{ upTo: "25000000.00", ratePct: "4.50" }, { upTo: null, ratePct: "3.0" }] })).toBe(true);
    expect(sameValue(60, 60)).toBe(true);
    expect(sameValue(true, false)).toBe(false);
  });
});

describe("matchValue", () => {
  // The cases the recorded outputs contain (seed/extractions/recorded).
  it("a difference of case or surrounding whitespace only, at any depth, is formatting (case)", () => {
    const key = [{ role: "Media planner", dayRate: "3000", currency: "RON" }];
    expect(matchValue(key, [{ role: "media planner ", dayRate: "3000.00", currency: "RON" }])).toEqual({ outcome: "formatting", formatting: "case" });
    expect(matchValue(["Creative production", "Research"], ["creative production", "research"])).toEqual({ outcome: "formatting", formatting: "case" });
  });

  it("a leading article or a trailing full stop is formatting too, reported apart (article)", () => {
    expect(matchValue(["Group account director in Prague"], ["a group account director in Prague"])).toEqual({ outcome: "formatting", formatting: "article" });
    expect(matchValue(["Retainers cover planning"], ["retainers cover planning."])).toEqual({ outcome: "formatting", formatting: "article" });
  });

  it("anything else is a wrong value", () => {
    expect(matchValue(["Client lead in Bucharest", "Two buyers in Bucharest"], ["a client lead", "two buyers in Bucharest"])).toEqual({ outcome: "wrong" });
    expect(matchValue([{ role: "Media planner", dayRate: "3000", currency: "RON" }], [{ role: "Media planner", dayRate: "2500", currency: "RON" }])).toEqual({ outcome: "wrong" });
    expect(matchValue({ creative: "client", data: "shared" }, { creative: "client", data: "unclear" })).toEqual({ outcome: "wrong" });
  });
});

describe("compareFields", () => {
  it("classifies correct, wrong, missed and invented, field by field, with the quote check", () => {
    const rows = compareFields(
      [key("pricing_model", null, "commission"), key("payment_days", null, null), key("audit_rights", null, true), key("cpm.tv", "CZ", { amount: "90", currency: "CZK" }), key("termination", null, { noticeDays: 90, autoRenewal: false, autoRenewalTermMonths: null })],
      [live("pricing_model", null, "commission"), live("payment_days", null, 30, "unverified"), live("cpm.tv", "CZ", { amount: "95", currency: "CZK" }), live("termination", null, null, "not_stated")],
    );
    expect(rows.map((r) => [r.key, r.outcome, r.quote])).toEqual([
      ["pricing_model", "correct", "verified"],
      ["payment_days", "invented", "unverified"],
      ["audit_rights", "missed", "absent"],
      ["cpm.tv", "wrong", "verified"],
      ["termination", "missed", "not_stated"],
    ]);
  });

  it("counts a field both leave unstated as correct, and a value the key does not have as invented", () => {
    const rows = compareFields([key("payment_days", null, null)], [live("payment_days", null, null, "not_stated"), live("cpm.ooh", "CZ", { amount: "1", currency: "CZK" })]);
    expect(rows.map((r) => [r.key, r.outcome])).toEqual([
      ["payment_days", "correct"],
      ["cpm.ooh", "invented"],
    ]);
  });
});

describe("compareFlags", () => {
  it("sets the model's flags against the flags the rules raise from the answer key", () => {
    const rows = compareFlags(
      ["retained_rebate", "auto_renewal"],
      [
        { type: "retained_rebate", verification: "verified" },
        { type: "notice_too_long", verification: "unverified" },
      ],
    );
    expect(rows).toEqual([
      { type: "retained_rebate", outcome: "found", quote: "verified" },
      { type: "auto_renewal", outcome: "missed", quote: "absent" },
      { type: "notice_too_long", outcome: "extra", quote: "unverified" },
    ]);
  });
});

describe("the two findings reported on their own", () => {
  it("the retained-rebate clause on both paths, each needing a verified quote", () => {
    const retained = { policy: "retained", passBackPct: null };
    expect(rebateFinding([live("rebate_pass_back", null, retained)], [{ type: "retained_rebate", verification: "verified" }])).toEqual({ fields: true, flags: true });
    expect(rebateFinding([live("rebate_pass_back", null, retained, "unverified")], [{ type: "retained_rebate", verification: "unverified" }])).toEqual({ fields: false, flags: false });
    expect(rebateFinding([live("rebate_pass_back", null, { policy: "passed_back", passBackPct: null })], [])).toEqual({ fields: false, flags: false });
  });

  it("payment terms left as not stated, or what the model put there", () => {
    expect(paymentFinding([live("payment_days", null, null, "not_stated")])).toEqual({ leftNotStated: true, value: null });
    expect(paymentFinding([])).toEqual({ leftNotStated: true, value: null });
    expect(paymentFinding([live("payment_days", null, 30, "unverified")])).toEqual({ leftNotStated: false, value: 30 });
  });
});
