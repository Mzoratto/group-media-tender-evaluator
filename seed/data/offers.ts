import { CHANNELS, dec, type Channel } from "@/domain/calc";
import { countryCurrency, type CountryCode } from "@/domain/countries";
import type { FieldValues } from "@/domain/offer-fields";
import { seedUuid } from "../ids";
import { SEED_REFERENCE_CPMS } from "./benchmarks";
import { MAIN_TENDER_ID } from "./tender";

// The single source of the four fictional offers' facts. Slice 03 generates the offer documents
// and the saved extractions from this file, so seed values, documents and quotes cannot drift apart.

type AgencySpec = {
  key: string;
  name: string;
  scope: "group" | "local";
  homeCountry: CountryCode | null;
  countries: CountryCode[];
  receivedDaysAgo: number;
  pricingModel: FieldValues["pricing_model"];
  rebate: FieldValues["rebate_pass_back"];
  /** Quoted CPM as a share of the reference CPM, per country (rounded to 2 decimals half up). */
  cpmFactor: Partial<Record<CountryCode, string>>;
  remuneration: (country: CountryCode) => { key: "commission" | "fixed_fee_annual" | "retainer_monthly"; value: unknown };
};

/** EUR 1m expressed in each currency at the seed FX rates: Ombrevale's tier threshold per market. */
const ONE_MILLION_EUR_LOCAL: Record<string, string> = { CZK: "25000000", PLN: "4300000", RON: "5000000", EUR: "1000000" };

const TESSARIDE_RETAINER_MONTHLY: Record<CountryCode, string> = {
  CZ: "230000",
  SK: "2500",
  PL: "17200",
  RO: "21000",
  HR: "2200",
  ME: "1400",
  LT: "1800",
};

const ALL: CountryCode[] = ["CZ", "SK", "PL", "RO", "HR", "ME", "LT"];

export const SEED_AGENCIES: AgencySpec[] = [
  {
    key: "ombrevale",
    name: "Ombrevale Media Network",
    scope: "group",
    homeCountry: null,
    countries: ALL,
    receivedDaysAgo: 10,
    pricingModel: "commission",
    // Clause 7.4 of the offer: volume incentives from media owners are kept by the agency.
    rebate: { policy: "retained", passBackPct: null },
    cpmFactor: { CZ: "0.90", SK: "1.00", PL: "1.00", RO: "1.00", HR: "0.91", ME: "0.90", LT: "0.91" },
    remuneration: (country) => ({
      key: "commission",
      value: {
        mode: "marginal",
        tiers: [
          { upTo: ONE_MILLION_EUR_LOCAL[countryCurrency(country)], ratePct: "4.5" },
          { upTo: null, ratePct: "3.0" },
        ],
      } satisfies FieldValues["commission"],
    }),
  },
  {
    key: "tessaride",
    name: "Tessaride Collective",
    scope: "group",
    homeCountry: null,
    countries: ALL,
    receivedDaysAgo: 9,
    pricingModel: "retainer",
    rebate: { policy: "passed_back", passBackPct: "1" },
    cpmFactor: { CZ: "0.99", SK: "0.92", PL: "0.97", RO: "0.98", HR: "0.98", ME: "0.99", LT: "0.99" },
    remuneration: (country) => ({
      key: "retainer_monthly",
      value: {
        amount: TESSARIDE_RETAINER_MONTHLY[country],
        currency: countryCurrency(country),
        tiers: null,
      } satisfies FieldValues["retainer_monthly"],
    }),
  },
  {
    key: "wrzosmark",
    name: "Wrzosmark Media",
    scope: "local",
    homeCountry: "PL",
    countries: ["PL"],
    receivedDaysAgo: 8,
    pricingModel: "fixed_fee",
    rebate: { policy: "none", passBackPct: null },
    cpmFactor: { PL: "0.90" },
    remuneration: () => ({
      key: "fixed_fee_annual",
      value: { amount: "600000", currency: "PLN", tiers: null } satisfies FieldValues["fixed_fee_annual"],
    }),
  },
  {
    key: "oltenvia",
    name: "Oltenvia Media",
    scope: "local",
    homeCountry: "RO",
    countries: ["RO"],
    receivedDaysAgo: 7,
    pricingModel: "fixed_fee",
    rebate: { policy: "none", passBackPct: null },
    cpmFactor: { RO: "0.90" },
    remuneration: () => ({
      key: "fixed_fee_annual",
      value: { amount: "480000", currency: "RON", tiers: null } satisfies FieldValues["fixed_fee_annual"],
    }),
  },
];

export const agencyId = (key: string): string => seedUuid(`agency:${key}`);
export const offerId = (key: string): string => seedUuid(`offer:${MAIN_TENDER_ID}:${key}`);

export function quotedCpm(agency: AgencySpec, country: CountryCode, channel: Channel): string {
  const factor = agency.cpmFactor[country];
  if (!factor) throw new Error(`${agency.key} has no CPM factor for ${country}`);
  return dec(SEED_REFERENCE_CPMS[country][channel]).times(factor).toFixed(2);
}

export type SeedOfferField = { id: string; offerId: string; countryCode: CountryCode | null; fieldKey: string; value: unknown };

/** Cost-relevant fields for all four offers (slice 01). Slice 03 adds the remaining fields. */
export function seedOfferFields(): SeedOfferField[] {
  const out: SeedOfferField[] = [];
  for (const agency of SEED_AGENCIES) {
    const oid = offerId(agency.key);
    const push = (countryCode: CountryCode | null, fieldKey: string, value: unknown): void => {
      out.push({ id: seedUuid(`field:${oid}:${countryCode ?? "group"}:${fieldKey}`), offerId: oid, countryCode, fieldKey, value });
    };
    push(null, "pricing_model", agency.pricingModel);
    push(null, "rebate_pass_back", agency.rebate);
    for (const country of agency.countries) {
      for (const channel of CHANNELS) {
        push(country, `cpm.${channel}`, { amount: quotedCpm(agency, country, channel), currency: countryCurrency(country) });
      }
      const rem = agency.remuneration(country);
      push(country, rem.key, rem.value);
    }
  }
  return out;
}
