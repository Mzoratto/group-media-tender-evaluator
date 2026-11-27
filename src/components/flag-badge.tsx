import type { FlagView, ReviewView } from "@/db/queries/compliance";
import { FLAG_KIND_LABELS, FLAG_LABELS, REVIEW_STATUS_LABELS } from "@/domain/compliance-copy";

// Flag pills carry text and a symbol, never colour alone. Orange: a term to negotiate. Slate: an open
// question. Red stays reserved for "Needs Legal review" (slice 03 colour scheme).

const pill = "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset";

export function FlagBadge({ flag }: { flag: Pick<FlagView, "type" | "kind"> }) {
  const style = flag.kind === "term" ? "bg-orange-50 text-orange-900 ring-orange-300" : "bg-slate-100 text-slate-800 ring-slate-300";
  return (
    <span className={`${pill} ${style}`} title={FLAG_KIND_LABELS[flag.kind]}>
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
      <span className={`${pill} bg-red-50 text-red-800 ring-red-200`}>
        {REVIEW_STATUS_LABELS.outdated}
        <span className="font-normal"> · {review.updatedByName}</span>
      </span>
    );
  }
  const style = review.status === "needs_legal_review" ? "bg-red-50 text-red-800 ring-red-200" : "bg-emerald-50 text-emerald-800 ring-emerald-200";
  return (
    <span className={`${pill} ${style}`}>
      {REVIEW_STATUS_LABELS[review.status]}
      <span className="font-normal"> · {review.updatedByName}</span>
    </span>
  );
}
