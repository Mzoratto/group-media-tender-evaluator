import type { ReviewField } from "@/db/queries/offers";

// Status pills always carry text, never colour alone (D23). Green: verified / confirmed. Amber: needs a
// person (pending, quote not found, not stated). Red is kept for "needs Legal review" (slice 04).

const pill = "inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset";

export function VerificationPill({ verification }: { verification: ReviewField["verification"] }) {
  if (verification === "verified") return <span className={`${pill} bg-emerald-50 text-emerald-800 ring-emerald-200`}>Quote found in document</span>;
  if (verification === "unverified") return <span className={`${pill} bg-amber-100 text-amber-950 ring-amber-400`}>Quote not found in document</span>;
  return <span className={`${pill} bg-slate-100 text-slate-700 ring-slate-300`}>Not stated in the offer</span>;
}

export function ReviewPill({ field }: { field: Pick<ReviewField, "reviewStatus" | "reviewedByName"> }) {
  if (field.reviewStatus === "pending") return <span className={`${pill} bg-white text-amber-900 ring-amber-400`}>Needs review</span>;
  const verb = field.reviewStatus === "confirmed" ? "Confirmed" : "Corrected";
  return (
    <span className={`${pill} ${field.reviewStatus === "confirmed" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-slate-50 text-slate-700 ring-slate-200"}`}>
      {verb}
      {field.reviewedByName ? ` by ${field.reviewedByName}` : ""}
    </span>
  );
}

export function SourceQuote({ quote, location }: { quote: string | null; location: string | null }) {
  if (!quote) return null;
  return (
    <figure className="text-xs text-slate-600">
      <blockquote className="border-l-2 border-slate-300 pl-2 italic">“{quote}”</blockquote>
      {location && <figcaption className="mt-0.5 pl-2.5 not-italic text-slate-500">{location}</figcaption>}
    </figure>
  );
}
