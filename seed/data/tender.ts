import type { Channel, Currency } from "@/domain/calc";
import type { CountryCode } from "@/domain/countries";
import { seedUuid } from "../ids";

export const MAIN_TENDER_ID = seedUuid("tender:main");

export function mainTenderTitle(seedYear: number): string {
  return `${seedYear + 1} group media buying for a multi-market brand campaign`;
}

/** D49: the stored, clearly fictional tender reference, `DEMO-<year>-<nn>`. */
export function tenderReference(year: number, n: number): string {
  return `DEMO-${year}-${String(n).padStart(2, "0")}`;
}

/** D50: the main tender's criteria were fixed before its first offer arrived (offers arrive 10 to 7 days ago). */
export const MAIN_CRITERIA_FIXED_DAYS_AGO = 14;

/** Annual net media budget per country in local currency, and its channel split (%). Fictional. */
export const SEED_COUNTRY_PLANS: {
  code: CountryCode;
  currency: Currency;
  budget: string;
  split: Record<Channel, string>;
}[] = [
  { code: "CZ", currency: "CZK", budget: "60000000", split: { tv: "40", online_video: "20", display: "10", paid_social: "20", ooh: "10" } },
  { code: "SK", currency: "EUR", budget: "1200000", split: { tv: "40", online_video: "20", display: "10", paid_social: "20", ooh: "10" } },
  { code: "PL", currency: "PLN", budget: "12900000", split: { tv: "35", online_video: "25", display: "10", paid_social: "20", ooh: "10" } },
  { code: "RO", currency: "RON", budget: "10000000", split: { tv: "45", online_video: "20", display: "10", paid_social: "15", ooh: "10" } },
  { code: "HR", currency: "EUR", budget: "900000", split: { tv: "40", online_video: "20", display: "10", paid_social: "20", ooh: "10" } },
  { code: "ME", currency: "EUR", budget: "300000", split: { tv: "50", online_video: "10", display: "10", paid_social: "20", ooh: "10" } },
  { code: "LT", currency: "EUR", budget: "600000", split: { tv: "30", online_video: "25", display: "15", paid_social: "20", ooh: "10" } },
];

/** Fictional rates, local currency per 1 EUR, dated on the seed day. */
export const SEED_FX: { currency: Currency; ratePerEur: string }[] = [
  { currency: "CZK", ratePerEur: "25.000000" },
  { currency: "PLN", ratePerEur: "4.300000" },
  { currency: "RON", ratePerEur: "5.000000" },
  { currency: "EUR", ratePerEur: "1.000000" },
];

export const SEED_FX_SOURCE = "Fictional demo rate entered by the buyer";

export const SEED_TENDER_TERMS = {
  type: "rfp",
  category: "media_buying",
  status: "evaluation",
  contractMonths: 24,
  requestedPaymentDays: 60,
  maxNoticeDays: 90,
  auditRightsRequired: true,
  savingsBaselineEur: "10600000.00",
  scenarioLowPct: "-20",
  scenarioHighPct: "20",
  coordinationCostEur: "0",
  nearTieTolerancePct: "1.00",
  scoreTolerancePoints: "1.00",
} as const;

export function savingsBaselineLabel(seedYear: number): string {
  return `${seedYear} contracted rates applied to the ${seedYear + 1} plan`;
}
