import { computeFlags, type FlagField, type FlagType, type RequestedTerms } from "./flags";

// LLM flags beside the code rules (D29). The rules stay the source of contract flags; an LLM flag is a suggestion.
// It agrees when the rules raise the same flag from the offer's current fields; otherwise it is a disagreement:
// the model reports something the fields do not reflect, shown with the field it contradicts.

/** The field whose value decides each flag type (the slice 04 rules). */
export const FLAG_FIELD: Record<FlagType, string> = {
  retained_rebate: "rebate_pass_back",
  undisclosed_rebate: "rebate_pass_back",
  missing_audit_rights: "audit_rights",
  auto_renewal: "termination",
  notice_too_long: "termination",
  unclear_ip_ownership: "ip_ownership",
  ownership_not_client: "ip_ownership",
  payment_terms_worse: "payment_days",
  payment_terms_not_stated: "payment_days",
};

export type Agreement = { status: "agrees" } | { status: "disagrees"; fieldKey: string; fieldId: string | null; fieldValue: unknown };

/** Rule flags are whole-offer, so a country-specific suggestion agrees with a rule flag of the same type. */
export function flagAgreement(suggestion: { type: FlagType; countryCode: string | null }, fields: readonly FlagField[], terms: RequestedTerms): Agreement {
  if (computeFlags(fields, terms).some((f) => f.type === suggestion.type)) return { status: "agrees" };
  const fieldKey = FLAG_FIELD[suggestion.type];
  const field = fields.find((f) => f.fieldKey === fieldKey && f.countryCode === null);
  return { status: "disagrees", fieldKey, fieldId: field?.id ?? null, fieldValue: field?.value ?? null };
}
