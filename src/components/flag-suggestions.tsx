import Link from "next/link";
import { FlagDecisionForm } from "@/components/flag-suggestion-form";
import { SourceQuote } from "@/components/field-status";
import type { FlagSuggestionView } from "@/db/queries/flag-suggestions";
import { countryName } from "@/domain/countries";
import { describeFieldValue } from "@/domain/field-display";
import type { FormState } from "@/lib/form-state";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

// LLM flags are suggestions beside the code rules (D29): a person confirms or dismisses each with a reason.
// Status pills always carry text, never colour alone (D23).

export function SuggestionVerificationPill({ verification }: { verification: FlagSuggestionView["verification"] }) {
  if (verification === "verified") return <span className="pill pill-ok">Quote found in document</span>;
  if (verification === "unverified") return <span className="pill pill-warn">Quote not found in document</span>;
  return <span className="pill pill-ask">About something the offer does not state</span>;
}

export function AgreementPill({ suggestion }: { suggestion: Pick<FlagSuggestionView, "agreement" | "fieldLabel"> }) {
  if (suggestion.agreement.status === "agrees") return <span className="pill pill-ok">Agrees with the rules</span>;
  return <span className="pill pill-sentence pill-warn">Disagrees with the fields: {suggestion.fieldLabel}</span>;
}

function DecisionStatus({ suggestion: s }: { suggestion: FlagSuggestionView }) {
  if (s.status === "pending") return <span className="pill pill-warn">Pending</span>;
  return (
    <p className={`rounded-control px-2 py-1 text-sm ${s.status === "confirmed" ? "bg-ok-bg text-ok-fg" : "bg-ask-bg text-ask-fg"}`}>
      <span className="font-bold">
        {s.status === "confirmed" ? "Confirmed" : "Dismissed"} by {s.decidedByName ?? "unknown"}:
      </span>{" "}
      {s.decisionReason}
    </p>
  );
}

/** One offer's flag suggestions on the compliance page, each with its decision form. Renders nothing when there are none. */
export function FlagSuggestionList({
  agencyName,
  suggestions,
  actionFor,
  fieldHref,
}: {
  agencyName: string;
  suggestions: FlagSuggestionView[];
  actionFor: (s: FlagSuggestionView) => Action;
  /** The field on the review screen, for "correct the field first". */
  fieldHref: (fieldId: string) => string;
}) {
  if (suggestions.length === 0) return null;
  const sources = [...new Set(suggestions.map((s) => s.sourceLabel))].join("; ");
  return (
    <section aria-label={`Flag suggestions for ${agencyName}`} className="space-y-2 rounded-card border border-line p-3">
      <div>
        <h4 className="text-sm font-extrabold">Flag suggestions</h4>
        <p className="text-xs text-muted">
          Suggested by {sources}. A suggestion is not a contract flag until a person confirms it with a reason; the flags above come from the code rules.
        </p>
      </div>
      <ul className="divide-y divide-line">
        {suggestions.map((s) => {
          const fieldId = s.agreement.status === "disagrees" ? s.agreement.fieldId : null;
          return (
            <li key={s.id} className="grid gap-3 py-3 md:grid-cols-[minmax(0,1fr)_18rem]">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="pill pill-sentence pill-ask">Suggestion: {s.label}</span>
                  {s.countryCode && <span className="text-xs text-muted">{countryName(s.countryCode)}</span>}
                  <SuggestionVerificationPill verification={s.verification} />
                  <AgreementPill suggestion={s} />
                </div>
                <SourceQuote quote={s.quote} location={s.location} />
                <p className="text-sm">
                  <span className="text-muted">The model&apos;s reason: </span>
                  {s.reason}
                </p>
                <DecisionStatus suggestion={s} />
              </div>
              <FlagDecisionForm
                action={actionFor(s)}
                label={`${agencyName}: ${s.label}`}
                canConfirm={s.agreement.status === "agrees"}
                fieldHref={fieldId ? fieldHref(fieldId) : null}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * The top of an offer's review screen: pending suggestions whose flag the fields do not reflect (D29). Each is
 * resolved by correcting the field or by dismissing it with a reason. Renders nothing when there are none.
 */
export function Disagreements({
  agencyName,
  suggestions,
  actionFor,
  fieldHref,
}: {
  agencyName: string;
  /** Pending disagreements in the current view. */
  suggestions: FlagSuggestionView[];
  actionFor: (s: FlagSuggestionView) => Action;
  /** Selects the field on this screen. */
  fieldHref: (fieldId: string) => string;
}) {
  if (suggestions.length === 0) return null;
  return (
    <section aria-label="Disagreements" className="card space-y-3 border-warn-fg/40 p-5">
      <div>
        <h2 className="text-base font-extrabold">
          {suggestions.length} {suggestions.length === 1 ? "disagreement" : "disagreements"} between the flag suggestions and the fields
        </h2>
        <p className="text-sm text-muted">
          The model flags something the fields do not show. Correct the field, or dismiss the suggestion with a reason.
        </p>
      </div>
      <ul className="divide-y divide-line" aria-label="Disagreements to resolve">
        {suggestions.map((s) => {
          if (s.agreement.status !== "disagrees") return null;
          const { fieldId, fieldKey, fieldValue } = s.agreement;
          return (
            <li key={s.id} className="grid gap-3 py-3 md:grid-cols-[minmax(0,1fr)_18rem]">
              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold">
                  <span className="pill pill-sentence pill-ask">Suggestion: {s.label}</span>
                  {s.countryCode && <span className="ml-1.5 text-xs font-normal text-muted">{countryName(s.countryCode)}</span>}
                </h3>
                <SuggestionVerificationPill verification={s.verification} />
                <SourceQuote quote={s.quote} location={s.location} />
                <p className="text-sm">
                  <span className="text-muted">The model&apos;s reason: </span>
                  {s.reason}
                </p>
                <p className="text-sm">
                  Contradicts the field <span className="font-bold">{s.fieldLabel}</span>: {describeFieldValue(fieldKey, fieldValue)}
                </p>
                {fieldId ? (
                  <Link href={fieldHref(fieldId)} className="text-sm font-bold underline">
                    Correct the field<span className="sr-only">: {s.fieldLabel}</span>
                  </Link>
                ) : (
                  <p className="text-xs text-muted">The field is not in this offer; dismiss the suggestion if the offer does not support it.</p>
                )}
              </div>
              <FlagDecisionForm action={actionFor(s)} label={`${agencyName}: ${s.label}`} canConfirm={false} fieldHref={null} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
