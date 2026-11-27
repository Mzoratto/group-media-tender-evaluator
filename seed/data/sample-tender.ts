import type { CountryCode } from "@/domain/countries";
import { seedUuid } from "../ids";
import { SEED_COUNTRY_PLANS, SEED_FX, SEED_TENDER_TERMS } from "./tender";

// D21/D22: a separate sample tender for the planted test cases. It never counts in dashboards, savings
// or the benchmark database, and its offer is hand-written and never re-recorded.

export const SAMPLE_TENDER_ID = seedUuid("tender:sample-planted");
export const SAMPLE_TENDER_TITLE = "Sample: planted test cases";

/** D50 planted case: criteria changed after the sample offer was received (6 days ago). */
export const SAMPLE_CRITERIA_FIXED_DAYS_AGO = 3;

const cz = SEED_COUNTRY_PLANS.find((p) => p.code === "CZ");
if (!cz) throw new Error("CZ plan missing");

export const SAMPLE_COUNTRY_PLANS = [{ ...cz, budget: "2000000" }];
export const SAMPLE_FX = SEED_FX.filter((fx) => fx.currency === "CZK" || fx.currency === "EUR");
export const SAMPLE_TENDER_TERMS = { ...SEED_TENDER_TERMS, status: "evaluation", savingsBaselineEur: null } as const;

export const SAMPLE_AGENCY = {
  key: "sample-planted",
  name: "Sample agency (planted test cases)",
  scope: "local" as const,
  homeCountry: "CZ" as CountryCode,
  countries: ["CZ"] as CountryCode[],
  receivedDaysAgo: 6,
};
