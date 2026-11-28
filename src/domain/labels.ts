// Display labels for stored codes.

export const TENDER_TYPE_LABELS: Record<string, string> = {
  rfq: "RFQ",
  rfp: "RFP",
  pitch_brief: "Agency pitch brief",
};

export const CATEGORY_LABELS: Record<string, string> = {
  media_buying: "Media buying",
  creative: "Creative",
  production: "Production",
  sponsorship: "Sponsorship",
  crm_tooling: "CRM tooling",
};

export const PRICING_MODEL_LABELS: Record<string, string> = {
  commission: "Commission",
  fixed_fee: "Fixed fee",
  retainer: "Retainer",
  mixed: "Mixed",
};

export const MISSING_REASON_LABELS: Record<string, string> = {
  not_stated: "not stated",
  pending_review: "awaiting buyer confirmation",
  currency_mismatch: "in a different currency",
  tier_mode_not_stated: "tier mode not stated: buyer must choose",
  reference_cpm_missing: "no reference CPM",
};

/** Short labels for cost notes, shown once per offer in the cost table header. */
export const COST_NOTE_LABELS: Record<string, { label: string; flag: boolean }> = {
  rebate_retained: { label: "Retained rebates: not subtracted", flag: true },
  rebate_undisclosed: { label: "Undisclosed rebates: not subtracted", flag: true },
  rebate_not_quantified: { label: "Rebate pass-back not quantified", flag: false },
  rebate_not_stated: { label: "Rebate policy not stated", flag: false },
  group_level_fee: { label: "Fee quoted at group level only", flag: false },
};

/** Audit log: field names as people read them. */
export const AUDIT_FIELD_LABELS: Record<string, string> = {
  coordination_cost_eur: "Coordination cost per additional agency (EUR)",
  near_tie_tolerance_pct: "Near-tie tolerance (%)",
  score_tolerance_points: "Score tolerance (points)",
  scenario_low_pct: "Low scenario adjustment (%)",
  scenario_high_pct: "High scenario adjustment (%)",
  rate_per_eur: "FX rate (local currency per EUR)",
  rate_date: "FX rate date",
  source_label: "FX rate source",
  override_cpm_local: "Reference CPM override (local currency)",
  value: "Value",
  review_status: "Review status",
  fields_confirmed: "Fields confirmed",
  status: "Status",
  text: "Text",
  archived: "Archived",
  score: "Score",
  approval: "Approval",
  proposal: "Procurement proposal",
  home_country: "Home country",
  // Tender setup (slice 08).
  created: "Created",
  reference: "Reference",
  title: "Title",
  type: "Type",
  category: "Category",
  contract_months: "Contract length (months)",
  requested_payment_days: "Requested payment terms (days)",
  max_notice_days: "Maximum notice period (days)",
  audit_rights_required: "Audit rights required",
  savings_baseline_eur: "Savings baseline (EUR)",
  savings_baseline_label: "Savings baseline label",
  criteria_fixed_on: "Criteria fixed on",
  annual_budget_local: "Annual net media budget (local currency)",
  pct: "Share (%)",
  added: "Added",
  removed: "Removed",
  name: "Name",
  description: "Description",
  kind: "Kind",
  method: "How it is scored",
  weight: "Weight (%)",
  brief_markdown: "Draft brief",
  supplier: "Supplier",
  country_code: "Country",
  annual_value: "Annual value (local currency)",
  currency: "Currency",
  fx_rate_per_eur: "Exchange rate (local currency per EUR)",
  fx_date: "Exchange rate date",
  start_date: "Start date",
  end_date: "End date",
  notice_days: "Notice period (days)",
  auto_renewal: "Renews automatically",
  renewal_term_months: "Renewal term (months)",
  request_text: "Request",
  reply_received_on: "Reply received",
  revision: "Revised figure",
  lot: "Lot",
  held_on: "Held on",
  participant: "Participant",
  bid: "Bid",
  question: "Question",
  answer: "Answer",
  comment: "Comment for procurement",
};

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  tender: "Tender settings",
  tender_fx_rate: "Exchange rate",
  tender_reference_cpm: "Reference CPM",
  offer: "Offer review",
  offer_field: "Offer field",
  review_item: "Legal review",
  checklist_item: "Checklist item",
  score: "Score",
  score_suggestion: "Score suggestion",
  flag_suggestion: "Flag suggestion",
  memo: "Decision memo",
  user: "User profile",
  tender_country: "Country in scope",
  tender_channel_split: "Channel split",
  criterion: "Criterion",
  contract: "Contract",
  negotiation_round: "Negotiation round",
  negotiation_revision: "Revised figure",
  auction: "E-auction",
  clarification: "Clarification",
};
