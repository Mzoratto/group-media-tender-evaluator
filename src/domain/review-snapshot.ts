import { canonicalJson } from "./canonical-json";

// A Legal review is about one fact: the field value and source quote behind a flag, or the text of a
// checklist item. The review stores what it saw; when the fact changes, "Reviewed by Legal" no longer
// applies and the item is open again ("Reviewed by Legal for an earlier value – needs re-review").

export type Snapshot = { value: unknown; quote: string | null };
export type ReviewState = "none" | "needs_review" | "reviewed" | "outdated";

export function sameSnapshot(a: Snapshot, b: Snapshot): boolean {
  return canonicalJson(a.value) === canonicalJson(b.value) && (a.quote ?? null) === (b.quote ?? null);
}

export function reviewState(
  review: { status: "needs_legal_review" | "reviewed_by_legal"; snapshot: Snapshot } | null,
  current: Snapshot,
): ReviewState {
  if (!review) return "none";
  if (review.status === "needs_legal_review") return "needs_review";
  return sameSnapshot(review.snapshot, current) ? "reviewed" : "outdated";
}
