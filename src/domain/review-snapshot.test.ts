import { describe, expect, it } from "vitest";
import { reviewState, sameSnapshot } from "./review-snapshot";

const reviewed = (snapshot: { value: unknown; quote: string | null }) => ({ status: "reviewed_by_legal" as const, snapshot });

describe("sameSnapshot", () => {
  it("ignores key order in stored values", () => {
    expect(
      sameSnapshot(
        { value: { noticeDays: 120, autoRenewal: false }, quote: "q" },
        { value: { autoRenewal: false, noticeDays: 120 }, quote: "q" },
      ),
    ).toBe(true);
  });

  it("differs when the value or the quote differs", () => {
    expect(sameSnapshot({ value: 120, quote: "q" }, { value: 150, quote: "q" })).toBe(false);
    expect(sameSnapshot({ value: 120, quote: "q" }, { value: 120, quote: "other wording" })).toBe(false);
  });
});

describe("reviewState", () => {
  it("is current when Legal reviewed exactly what is there now", () => {
    expect(reviewState(reviewed({ value: 120, quote: "q" }), { value: 120, quote: "q" })).toBe("reviewed");
  });

  it("is outdated when the fact changed after Legal reviewed it", () => {
    expect(reviewState(reviewed({ value: 120, quote: "q" }), { value: 150, quote: "q2" })).toBe("outdated");
  });

  it("keeps 'needs Legal review' open whatever changed, and is none without a review", () => {
    expect(reviewState({ status: "needs_legal_review", snapshot: { value: 1, quote: null } }, { value: 2, quote: null })).toBe("needs_review");
    expect(reviewState(null, { value: 2, quote: null })).toBe("none");
  });
});
