import type { FlagType } from "@/domain/flags";

// Every user-facing string about flags, checklists and Legal review. The app never gives a verdict on
// whether something is lawful or compliant (slice 04); compliance-copy.test.ts checks these strings.

export const FLAG_LABELS: Record<FlagType, string> = {
  retained_rebate: "Retained rebates",
  undisclosed_rebate: "Rebates not disclosed",
  missing_audit_rights: "Audit rights missing",
  auto_renewal: "Automatic renewal",
  notice_too_long: "Notice period longer than requested",
  unclear_ip_ownership: "Ownership of creative work or data unclear",
  ownership_not_client: "Ownership not solely with the client",
  payment_terms_worse: "Payment terms shorter than requested",
  payment_terms_not_stated: "Payment terms not stated",
};

export const FLAG_KIND_LABELS = {
  term: "Term to negotiate",
  open_question: "Open question for the agency",
} as const;

export const REVIEW_STATUS_LABELS = {
  needs_legal_review: "Needs Legal review",
  reviewed_by_legal: "Reviewed by Legal",
  outdated: "Reviewed by Legal for an earlier value – needs re-review",
} as const;

export const TOPIC_LABELS = {
  gambling_advertising: "Gambling advertising",
  sponsorship: "Sponsorship",
} as const;

export const COMPLIANCE_COPY = {
  pageIntro:
    "Flags come from rules applied to each offer's fields and the tender's requested terms. They point at terms to negotiate or questions to ask; they are not a legal assessment. Send anything that needs a specialist view to Legal.",
  checklistIntro:
    "Country checklists for Legal to maintain. The seeded items are placeholders, not rules: Legal replaces them with the points they want checked for each tender.",
  legalOnly: "Only a user with the Legal role can mark items as reviewed by Legal or edit checklists. The role switcher is a demo convenience, not access control.",
  noFlags: "No flags for this offer.",
  noItems: "No checklist items for this country and topic yet.",
  placeholderPrefix: "Placeholder:",
} as const;

/** All strings above, for the wording test. */
export function allComplianceStrings(): string[] {
  return [
    ...Object.values(FLAG_LABELS),
    ...Object.values(FLAG_KIND_LABELS),
    ...Object.values(REVIEW_STATUS_LABELS),
    ...Object.values(TOPIC_LABELS),
    ...Object.values(COMPLIANCE_COPY),
  ];
}
