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

export const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  open: "Open for offers",
  evaluation: "In evaluation",
  recommended: "Recommendation drafted",
  approved: "Approved",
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
