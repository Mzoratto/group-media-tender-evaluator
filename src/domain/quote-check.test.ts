import { describe, expect, it } from "vitest";
import { normaliseForQuote, verifyQuote, type ExtractedDocument } from "./quote-check";

const doc: ExtractedDocument = {
  format: "pdf",
  sha256: "x",
  blocks: [
    { location: "p. 1", text: "Invoices are payable within\n60 days of the invoice date." },
    { location: "p. 2", text: "7.4 Volume-related incentives received from media owners are retained by the Agency." },
  ],
};

describe("normaliseForQuote", () => {
  it("collapses whitespace and line breaks", () => {
    expect(normaliseForQuote("payable  within\n 60\tdays")).toBe("payable within 60 days");
  });

  it("treats curly quotes, dashes and non-breaking spaces like their plain forms", () => {
    expect(normaliseForQuote("“Agency’s” fee – 30\u00a0days")).toBe("\"Agency's\" fee - 30 days");
  });
});

describe("verifyQuote", () => {
  it("is verified when the quote occurs at the stated location, even across a line break", () => {
    expect(verifyQuote(doc, "payable within 60 days", "p. 1")).toEqual({ status: "verified", foundAt: "p. 1" });
  });

  it("is verified at the real location when the stated location is wrong, and says where", () => {
    expect(verifyQuote(doc, "retained by the Agency", "p. 1")).toEqual({ status: "verified", foundAt: "p. 2" });
  });

  it("is unverified for a paraphrase", () => {
    expect(verifyQuote(doc, "the agency keeps volume incentives", "p. 2")).toEqual({ status: "unverified", foundAt: null });
  });

  it("is case-sensitive: changed wording is not the document's wording", () => {
    expect(verifyQuote(doc, "PAYABLE WITHIN 60 DAYS", "p. 1").status).toBe("unverified");
  });

  it("is unverified for an empty quote", () => {
    expect(verifyQuote(doc, "   ", "p. 1").status).toBe("unverified");
  });
});
