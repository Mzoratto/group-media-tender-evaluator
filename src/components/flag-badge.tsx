import type { FlagView, ReviewView } from "@/db/queries/compliance";
import { FLAG_KIND_LABELS, FLAG_LABELS, REVIEW_STATUS_LABELS } from "@/domain/compliance-copy";

// Flag pills carry text and a symbol, never colour alone. Warn: a flag (term to negotiate or open question,
// the kind is in the title and for screen readers) and "Needs Legal review". Ok: reviewed by Legal.

export function FlagBadge({ flag }: { flag: Pick<FlagView, "type" | "kind"> }) {
  return (
    <span className="pill pill-sentence pill-warn relative" title={FLAG_KIND_LABELS[flag.kind]}>
      <span aria-hidden>⚑</span>
      {FLAG_LABELS[flag.type]}
      <span className="sr-only"> ({FLAG_KIND_LABELS[flag.kind]})</span>
    </span>
  );
}

export function LegalReviewPill({ review }: { review: ReviewView | null }) {
  if (!review) return null;
  if (review.state === "outdated") {
    return (
      <span className="pill pill-warn">
        {REVIEW_STATUS_LABELS.outdated}
        <span className="font-normal"> · {review.updatedByName}</span>
      </span>
    );
  }
  const style = review.status === "needs_legal_review" ? "pill-warn" : "pill-ok";
  return (
    <span className={`pill ${style}`}>
      {REVIEW_STATUS_LABELS[review.status]}
      <span className="font-normal"> · {review.updatedByName}</span>
    </span>
  );
}
