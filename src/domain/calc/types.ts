import type Decimal from "decimal.js";

export const CHANNELS = ["tv", "online_video", "display", "paid_social", "ooh"] as const;
export type Channel = (typeof CHANNELS)[number];

export const CURRENCIES = ["CZK", "PLN", "RON", "EUR"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Local currency units per 1 EUR. EUR amount = local amount / ratePerEur. */
export type FxRate = { currency: Currency; ratePerEur: Decimal; date: string; source: string };

export type UnavailableReason = "not_stated" | "pending_review" | "currency_mismatch";

/** A confirmed (or corrected) offer value, or the reason it cannot be used. */
export type Avail<T> = { ok: true; value: T } | { ok: false; reason: UnavailableReason };

export type MissingReason = UnavailableReason | "tier_mode_not_stated" | "reference_cpm_missing";
export type Missing = { field: string; reason: MissingReason };

export type PricingModel = "commission" | "fixed_fee" | "retainer" | "mixed";

export type CommissionTerms = {
  /** `single`: one rate, one tier with upTo null. `not_stated`: tiers given without saying how they apply. */
  mode: "single" | "marginal" | "whole_volume" | "not_stated";
  /** Ascending; the last tier has upTo null. Thresholds are media cost in the country's currency. */
  tiers: { upTo: Decimal | null; ratePct: Decimal }[];
};

/** Fixed annual fee or monthly retainer. Tiers only when the offer states them (by annual media cost). */
export type FeeTerms = {
  amount: Decimal;
  currency: Currency;
  tiers: { upToMedia: Decimal | null; amount: Decimal }[] | null;
};

export type RebateTerms = {
  policy: "passed_back" | "retained" | "undisclosed" | "none";
  /** Share of media cost passed back to the client; null when the offer does not quantify it. */
  passBackPct: Decimal | null;
};

/** What one offer states for one country. Fees with feeScope "group" are handled by groupCost. */
export type OfferCountryTerms = {
  pricingModel: Avail<PricingModel>;
  feeScope: "per_country" | "group";
  cpms: Record<Channel, Avail<Decimal>>;
  commission: Avail<CommissionTerms>;
  fixedFeeAnnual: Avail<FeeTerms>;
  retainerMonthly: Avail<FeeTerms>;
  rebate: Avail<RebateTerms>;
};

/** The tender's reference media plan for one country. refCpm is the benchmark snapshot (or override). */
export type CountryPlan = {
  countryCode: string;
  currency: Currency;
  budget: Decimal;
  splitPct: Record<Channel, Decimal>;
  refCpm: Record<Channel, Decimal | null>;
};

export type ReferencePlanRow = {
  channel: Channel;
  splitPct: Decimal;
  budgetShare: Decimal;
  refCpm: Decimal | null;
  /** Null when the channel has budget but no reference CPM. */
  impressions: Decimal | null;
  formula: string;
};

export type Line = { key: string; label: string; amount: Decimal; currency: Currency; formula: string };

export type CostNote = {
  kind: "rebate_retained" | "rebate_undisclosed" | "rebate_not_quantified" | "rebate_not_stated" | "group_level_fee";
  text: string;
};

export type CompleteCountryCost = {
  status: "complete";
  countryCode: string;
  currency: Currency;
  lines: Line[];
  notes: CostNote[];
  mediaCost: Decimal;
  /** Null when the offer's fee sits at group level. */
  remuneration: Decimal | null;
  remunerationAtGroupLevel: boolean;
  rebatePassedBack: Decimal;
  totalLocal: Decimal;
  totalEur: Decimal;
  eurFormula: string;
  fx: FxRate;
};

export type IncompleteCountryCost = {
  status: "incomplete";
  countryCode: string;
  currency: Currency;
  lines: Line[];
  notes: CostNote[];
  missing: Missing[];
};

export type CountryCost = CompleteCountryCost | IncompleteCountryCost;

export type GroupCost = {
  status: "complete" | "incomplete";
  /** Null unless every country is complete. */
  totalEur: Decimal | null;
  /** Sum of the complete countries plus group-level lines; shown only as a labelled partial sum. */
  partialEur: Decimal;
  completeCount: number;
  countryCount: number;
  groupLines: Line[];
};
