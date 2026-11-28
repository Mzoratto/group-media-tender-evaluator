import type { FieldValues } from "@/domain/offer-fields";

// Contract flags (slice 04, D29): computed in code from an offer's current field values and the tender's
// requested terms. Rules are the source of flags; nothing is stored, so a correction changes them at once.

export const FLAG_TYPES = [
  "retained_rebate",
  "undisclosed_rebate",
  "missing_audit_rights",
  "auto_renewal",
  "notice_too_long",
  "unclear_ip_ownership",
  "ownership_not_client",
  "payment_terms_worse",
  "payment_terms_not_stated",
] as const;
export type FlagType = (typeof FLAG_TYPES)[number];

export type RequestedTerms = { requestedPaymentDays: number; maxNoticeDays: number; auditRightsRequired: boolean };

export type FlagField = {
  id: string;
  fieldKey: string;
  countryCode: string | null;
  value: unknown;
  sourceQuote: string | null;
  sourceLocation: string | null;
};

export type Flag = {
  type: FlagType;
  /** `term`: the offer states something the buyer should negotiate. `open_question`: the offer is silent. */
  kind: "term" | "open_question";
  countryCode: string | null;
  sourceFieldId: string | null;
  quote: string | null;
  location: string | null;
  detail: string;
};

export function computeFlags(fields: readonly FlagField[], terms: RequestedTerms): Flag[] {
  const flags: Flag[] = [];
  const group = (key: string) => fields.find((f) => f.fieldKey === key && f.countryCode === null);
  const raise = (type: FlagType, field: FlagField | undefined, detail: string, kind: Flag["kind"] = "term"): void => {
    const stated = field !== undefined && field.value !== null;
    flags.push({
      type,
      kind,
      countryCode: null,
      sourceFieldId: field?.id ?? null,
      quote: stated ? field.sourceQuote : null,
      location: stated ? field.sourceLocation : null,
      detail,
    });
  };

  const rebateField = group("rebate_pass_back");
  const rebate = (rebateField?.value ?? null) as FieldValues["rebate_pass_back"] | null;
  if (rebate?.policy === "retained") raise("retained_rebate", rebateField, "Volume rebates from media owners are kept by the agency");
  else if (rebate?.policy === "undisclosed") raise("undisclosed_rebate", rebateField, "The offer does not disclose what happens to volume rebates");
  else if (rebate === null) raise("undisclosed_rebate", rebateField, "The offer does not state its rebate policy", "open_question");

  const auditField = group("audit_rights");
  const audit = (auditField?.value ?? null) as boolean | null;
  if (terms.auditRightsRequired && audit !== true) {
    if (audit === false) raise("missing_audit_rights", auditField, "The offer grants no audit rights; the tender requires them");
    else raise("missing_audit_rights", auditField, "The offer does not state audit rights; the tender requires them", "open_question");
  }

  const terminationField = group("termination");
  const termination = (terminationField?.value ?? null) as FieldValues["termination"] | null;
  if (termination?.autoRenewal) {
    const period = termination.autoRenewalTermMonths ? ` for ${termination.autoRenewalTermMonths} months` : "";
    raise("auto_renewal", terminationField, `Renews automatically${period} unless notice is given`);
  }
  if (termination?.noticeDays != null && termination.noticeDays > terms.maxNoticeDays) {
    raise("notice_too_long", terminationField, `${termination.noticeDays} days' notice; the tender allows at most ${terms.maxNoticeDays} days`);
  }

  const ipField = group("ip_ownership");
  const ip = (ipField?.value ?? null) as FieldValues["ip_ownership"] | null;
  if (ip === null) raise("unclear_ip_ownership", ipField, "The offer does not say who owns creative work and data", "open_question");
  else {
    // Unclear: ownership is mentioned but left open. Stated as the agency's or shared: a term to negotiate.
    if (ip.creative === "unclear" || ip.data === "unclear") {
      const unclear = [ip.creative === "unclear" && "creative work", ip.data === "unclear" && "data"].filter(Boolean).join(" and ");
      raise("unclear_ip_ownership", ipField, `Ownership of ${unclear} is unclear`);
    }
    const holder = (owner: string): string | null => (owner === "agency" ? "owned by the agency" : owner === "shared" ? "shared between the client and the agency" : null);
    const notClient = [holder(ip.creative) && `creative work is ${holder(ip.creative)}`, holder(ip.data) && `campaign data is ${holder(ip.data)}`].filter(Boolean).join("; ");
    if (notClient) raise("ownership_not_client", ipField, `${notClient.charAt(0).toUpperCase()}${notClient.slice(1)}`);
  }

  const paymentField = group("payment_days");
  const payment = (paymentField?.value ?? null) as number | null;
  if (payment === null) raise("payment_terms_not_stated", paymentField, "The offer does not state payment terms", "open_question");
  else if (payment < terms.requestedPaymentDays) {
    raise("payment_terms_worse", paymentField, `${payment} days; the tender requests ${terms.requestedPaymentDays} days`);
  }

  return flags;
}
