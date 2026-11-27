import type { ReviewField } from "@/db/queries/offers";

// Status pills always carry text, never colour alone (D23). Ok: verified / confirmed. Warn: needs a person
// (pending, quote not found). Ask: neutral (not stated, corrected).

export function VerificationPill({ verification }: { verification: ReviewField["verification"] }) {
  if (verification === "verified") return <span className="pill pill-ok">Quote found in document</span>;
  if (verification === "unverified") return <span className="pill pill-warn">Quote not found in document</span>;
  return <span className="pill pill-ask">Not stated in the offer</span>;
}

export function ReviewPill({ field }: { field: Pick<ReviewField, "reviewStatus" | "reviewedByName"> }) {
  if (field.reviewStatus === "pending") return <span className="pill pill-warn">Needs review</span>;
  const verb = field.reviewStatus === "confirmed" ? "Confirmed" : "Corrected";
  return (
    <span className={`pill ${field.reviewStatus === "confirmed" ? "pill-ok" : "pill-ask"}`}>
      {verb}
      {field.reviewedByName ? ` by ${field.reviewedByName}` : ""}
    </span>
  );
}

export function SourceQuote({ quote, location }: { quote: string | null; location: string | null }) {
  if (!quote) return null;
  return (
    <figure className="text-xs text-muted">
      <blockquote className="border-l-2 border-line pl-2 italic">“{quote}”</blockquote>
      {location && <figcaption className="mt-0.5 pl-2.5 not-italic text-muted">{location}</figcaption>}
    </figure>
  );
}
