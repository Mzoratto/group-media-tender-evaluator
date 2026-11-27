import { describe, expect, it } from "vitest";
import type { ExtractedDocument } from "@/domain/quote-check";
import { checkFields, checkFlags, extractOffer } from "./extraction";
import type { LlmProvider } from "./provider";

const doc: ExtractedDocument = {
  format: "text",
  sha256: "x",
  blocks: [
    { location: "¶ 1", text: "Pricing: a fixed annual fee of 1,200,000 CZK." },
    { location: "¶ 2", text: "Volume rebates are retained by the agency." },
  ],
};

describe("checkFields", () => {
  it("verifies quotes in code and marks values the offer does not state", () => {
    const { fields, dropped } = checkFields(doc, ["CZ"], [
      { key: "pricing_model", countryCode: null, value: "fixed_fee", quote: "a fixed annual fee of 1,200,000 CZK", location: "¶ 1" },
      { key: "rebate_pass_back", countryCode: null, value: { policy: "retained", passBackPct: null }, quote: "Rebates are kept by the agency", location: "¶ 2" },
      { key: "payment_days", countryCode: null, value: null, quote: null, location: null },
    ]);
    expect(dropped).toEqual([]);
    expect(fields.map((f) => [f.key, f.verification])).toEqual([
      ["pricing_model", "verified"],
      // A paraphrase is not in the document: unverified, for a person to check.
      ["rebate_pass_back", "unverified"],
      ["payment_days", "not_stated"],
    ]);
  });

  it("drops and lists unknown keys, bad shapes, wrong scope, other countries and duplicates", () => {
    const { fields, dropped } = checkFields(doc, ["CZ"], [
      { key: "favourite_colour", countryCode: null, value: "blue", quote: null, location: null },
      { key: "payment_days", countryCode: null, value: "sixty", quote: null, location: null },
      { key: "payment_days", countryCode: "CZ", value: 60, quote: null, location: null },
      { key: "cpm.tv", countryCode: "PL", value: { amount: "90.00", currency: "PLN" }, quote: null, location: null },
      { key: "cpm.tv", countryCode: null, value: { amount: "90.00", currency: "CZK" }, quote: null, location: null },
      { key: "audit_rights", countryCode: null, value: true, quote: null, location: null },
      { key: "audit_rights", countryCode: null, value: false, quote: null, location: null },
    ]);
    expect(fields.map((f) => f.key)).toEqual(["audit_rights"]);
    expect(dropped).toEqual([
      "favourite_colour: not a field in the catalogue",
      expect.stringMatching(/^payment_days: value does not have the field's shape/),
      "payment_days (CZ): a whole-offer field given for a country",
      "cpm.tv (PL): a country this offer does not cover",
      "cpm.tv: a per-country field given without a country",
      "audit_rights: returned twice; the first is kept",
    ]);
    // A value without a quote cannot be verified.
    expect(fields[0].verification).toBe("unverified");
  });
});

describe("checkFlags", () => {
  it("verifies quoted flags and keeps flags about silence without a quote", () => {
    const flags = checkFlags(doc, ["CZ"], [
      { type: "retained_rebate", countryCode: null, quote: "Volume rebates are retained by the agency.", location: "¶ 2", reason: "Agency keeps rebates" },
      { type: "payment_terms_not_stated", countryCode: null, quote: null, location: null, reason: "No payment terms" },
      { type: "auto_renewal", countryCode: null, quote: "renews every year", location: "¶ 9", reason: "Invented" },
      { type: "notice_too_long", countryCode: "PL", quote: null, location: null, reason: "Other country" },
    ]);
    expect(flags.kept.map((f) => [f.type, f.verification])).toEqual([
      ["retained_rebate", "verified"],
      ["payment_terms_not_stated", "not_stated"],
      ["auto_renewal", "unverified"],
    ]);
    expect(flags.dropped).toEqual(["notice_too_long (PL): a country this offer does not cover"]);
  });
});

describe("extractOffer", () => {
  it("runs the two calls on the same text and reports both models, two calls and the tokens", async () => {
    const seen: string[] = [];
    const provider: LlmProvider = {
      extractFields: async (input) => {
        seen.push(input.blocks.map((b) => b.text).join("|"));
        return { output: { fields: [] }, model: "fields-model", usage: { inputTokens: 100, outputTokens: 10 } };
      },
      extractFlags: async (input) => {
        seen.push(input.blocks.map((b) => b.text).join("|"));
        return { output: { flags: [] }, model: "flags-model", usage: { inputTokens: 90, outputTokens: 5 } };
      },
      suggestScore: async () => {
        throw new Error("not used");
      },
    };
    const result = await extractOffer(provider, { doc, countries: ["CZ"], terms: { requestedPaymentDays: 60, maxNoticeDays: 90, auditRightsRequired: true } });
    expect(seen[0]).toBe(seen[1]);
    expect(result.models).toEqual({ fields: "fields-model", flags: "flags-model" });
    expect(result.calls).toBe(2);
    expect(result.usage).toEqual({ inputTokens: 190, outputTokens: 15 });
  });
});
