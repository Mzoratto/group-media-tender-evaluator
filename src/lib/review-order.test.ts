import { describe, expect, it } from "vitest";
import { nextFieldToReview } from "./review-order";

const f = (id: string, reviewStatus: "pending" | "confirmed" | "corrected") => ({ id, reviewStatus });

describe("nextFieldToReview", () => {
  it("moves to the next field that still needs review after the current one", () => {
    expect(nextFieldToReview([f("a", "pending"), f("b", "confirmed"), f("c", "pending")], "a")).toBe("c");
  });

  it("wraps around to earlier pending fields", () => {
    expect(nextFieldToReview([f("a", "pending"), f("b", "pending"), f("c", "confirmed")], "b")).toBe("a");
  });

  it("returns null when nothing else needs review, even if the current field is still pending", () => {
    expect(nextFieldToReview([f("a", "confirmed"), f("b", "pending")], "b")).toBeNull();
  });
});
