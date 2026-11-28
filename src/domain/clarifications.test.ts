import { describe, expect, it } from "vitest";
import {
  answerBlocker,
  clarificationRefs,
  clarificationState,
  createBlocker,
  inCountryView,
  recipientsLine,
  suggestedQuestion,
  validateAnswer,
  validateClarification,
  type RawClarificationForm,
} from "./clarifications";

const TODAY = "2026-11-28";
const raw = (patch: Partial<RawClarificationForm> = {}): RawClarificationForm => ({
  kind: "bidder_question",
  offerId: "",
  topic: "commercial",
  question: "  Should CPMs include ad serving?  ",
  askedOn: "2026-11-20",
  fieldKey: "",
  countryCode: "",
  ...patch,
});

describe("clarificationRefs", () => {
  it("numbers C-01, C-02, … by asked date, then by creation, then by id", () => {
    const at = (s: string) => new Date(`2026-11-20T${s}:00Z`);
    const refs = clarificationRefs([
      { id: "c", askedOn: "2026-11-22", createdAt: at("08:00") },
      { id: "b", askedOn: "2026-11-21", createdAt: at("10:00") },
      { id: "a", askedOn: "2026-11-21", createdAt: at("09:00") },
      { id: "e", askedOn: "2026-11-23", createdAt: at("09:00") },
      { id: "d", askedOn: "2026-11-23", createdAt: at("09:00") },
    ]);
    expect(Object.fromEntries(refs)).toEqual({ a: "C-01", b: "C-02", c: "C-03", d: "C-04", e: "C-05" });
  });

  it("keeps two digits up to 99 and grows past it", () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ id: String(i).padStart(3, "0"), askedOn: "2026-11-01", createdAt: new Date(i) }));
    const refs = clarificationRefs(items);
    expect(refs.get("000")).toBe("C-01");
    expect(refs.get("099")).toBe("C-100");
  });
});

describe("validateClarification", () => {
  it("trims the question and keeps the asking bidder optional for a bidder question", () => {
    expect(validateClarification(raw(), TODAY)).toEqual({
      ok: true,
      value: { kind: "bidder_question", offerId: null, topic: "commercial", question: "Should CPMs include ad serving?", askedOn: "2026-11-20", fieldKey: null, countryCode: null },
    });
  });

  it("drops a field on a bidder question: only requests carry one", () => {
    const parsed = validateClarification(raw({ fieldKey: "payment_days", countryCode: "PL" }), TODAY);
    expect(parsed.ok && [parsed.value.fieldKey, parsed.value.countryCode]).toEqual([null, null]);
  });

  it("needs the bidder for a request, and keeps its field and country", () => {
    expect(validateClarification(raw({ kind: "request_to_bidder" }), TODAY)).toEqual({ ok: false, errors: { offerId: "Choose the bidder to ask." } });
    const parsed = validateClarification(raw({ kind: "request_to_bidder", offerId: "o-1", fieldKey: "cpm.tv", countryCode: "PL" }), TODAY);
    expect(parsed.ok && parsed.value).toMatchObject({ offerId: "o-1", fieldKey: "cpm.tv", countryCode: "PL" });
  });

  it("refuses an empty or overlong question, an unknown topic or field, and a missing or future date", () => {
    const parsed = validateClarification(
      raw({ kind: "request_to_bidder", offerId: "o-1", question: "   ", topic: "pricing", askedOn: "2026-11-29", fieldKey: "made_up" }),
      TODAY,
    );
    expect(parsed).toEqual({
      ok: false,
      errors: {
        topic: "Choose a topic.",
        question: "Write the question.",
        askedOn: "The date the request was sent cannot be in the future.",
        fieldKey: "This is not a field of an offer.",
      },
    });
    expect(validateClarification(raw({ question: "x".repeat(2001), askedOn: "20.11.2026" }), TODAY)).toEqual({
      ok: false,
      errors: { question: "Keep the question under 2000 characters.", askedOn: "Enter the date the question was asked (YYYY-MM-DD)." },
    });
  });
});

describe("validateAnswer", () => {
  it("accepts an answer dated between the question and today", () => {
    expect(validateAnswer({ answer: " Quote them separately. ", answeredOn: "2026-11-21" }, "2026-11-20", TODAY)).toEqual({
      ok: true,
      value: { answer: "Quote them separately.", answeredOn: "2026-11-21" },
    });
  });

  it("refuses an empty answer and a date before the question or after today", () => {
    expect(validateAnswer({ answer: "", answeredOn: "2026-11-19" }, "2026-11-20", TODAY)).toEqual({
      ok: false,
      errors: { answer: "Write the answer.", answeredOn: "The answer cannot be dated before the question (20 Nov 2026)." },
    });
    expect(validateAnswer({ answer: "Yes.", answeredOn: "2026-12-01" }, "2026-11-20", TODAY)).toEqual({
      ok: false,
      errors: { answeredOn: "The date of the answer cannot be in the future." },
    });
  });
});

describe("roles", () => {
  it("procurement creates; Legal answers legal topics, procurement the others", () => {
    expect(createBlocker("procurement")).toBeNull();
    expect(createBlocker("legal")).toMatch(/Only the procurement role/);
    expect(answerBlocker("legal", "legal")).toBeNull();
    expect(answerBlocker("legal", "procurement")).toMatch(/Only the Legal role/);
    expect(answerBlocker("commercial", "procurement")).toBeNull();
    expect(answerBlocker("technical", "legal")).toMatch(/Only the procurement role/);
  });
});

describe("states, recipients and country view", () => {
  it("names the state by kind", () => {
    expect(clarificationState({ kind: "bidder_question", answer: null })).toBe("awaiting_answer");
    expect(clarificationState({ kind: "request_to_bidder", answer: null })).toBe("awaiting_reply");
    expect(clarificationState({ kind: "request_to_bidder", answer: "30 days" })).toBe("answered");
  });

  it("says who it went to", () => {
    const sent = (n: number) => Array.from({ length: n }, () => ({ sentOn: "2026-11-23" }));
    expect(recipientsLine({ kind: "bidder_question", answer: "Yes.", agencyName: null, recipients: sent(4) })).toBe("Sent to all 4 bidders on 23 Nov 2026.");
    expect(recipientsLine({ kind: "bidder_question", answer: null, agencyName: "Wrzosmark Media", recipients: [] })).toBe(
      "Not sent yet: the answer goes to every bidder at the same time.",
    );
    expect(recipientsLine({ kind: "request_to_bidder", answer: null, agencyName: "Tessaride Collective", recipients: sent(1) })).toBe(
      "Sent to Tessaride Collective only on 23 Nov 2026.",
    );
  });

  it("filters requests by their field's country; bidder questions are whole tender, requests without a country whole offer", () => {
    const q = { kind: "bidder_question", countryCode: null, offerCountries: ["PL"] };
    const plRequest = { kind: "request_to_bidder", countryCode: "PL", offerCountries: ["PL", "RO"] };
    const wholeOffer = { kind: "request_to_bidder", countryCode: null, offerCountries: ["RO"] };
    expect([q, plRequest, wholeOffer].map((c) => inCountryView(c, null))).toEqual([true, true, true]);
    expect([q, plRequest, wholeOffer].map((c) => inCountryView(c, "PL"))).toEqual([true, true, false]);
    expect([q, plRequest, wholeOffer].map((c) => inCountryView(c, "RO"))).toEqual([true, false, true]);
  });
});

describe("suggestedQuestion", () => {
  it("asks for the field in plain words, per country or for the whole offer", () => {
    expect(suggestedQuestion("payment_days", null)).toBe("Please state your payment terms for your offer as a whole.");
    expect(suggestedQuestion("audit_rights", "PL")).toBe("Please state your audit rights for Poland.");
    expect(suggestedQuestion("cpm.tv", "RO")).toBe("Please state your CPM: TV for Romania.");
  });
});
