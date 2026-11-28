import { addDays, addMonths } from "@/domain/calc";
import { countryCurrency, type CountryCode } from "@/domain/countries";
import type { TenderCategory } from "@/domain/tender-input";
import { todayInPrague } from "@/lib/today";
import { seedUuid } from "../ids";
import { SEED_FX } from "./tender";
import { SEED_BUYER_ID } from "./users";

// Ten fictional signed contracts for the contract tracker (slice 10). Supplier names checked by web search when this
// slice was built: no company found under them (Kestrova, Velmora, Quillmere, Nimbrook, Halcyra, Driftlark,
// Sorrelgate, Quorvane, Trellisby and Vantrowe were dropped because they are in use). Dates are relative to the
// seed day in Prague, the calendar the tracker counts in, so a deadline seeded 21 days ago reads "21 days ago".
// Notice deadlines: one passed 21 days ago on a contract that renews automatically (owner, slice 10), three within
// 90 days, two within 91–180 days, four later.

type ContractSeed = {
  key: string;
  supplier: string;
  countryCode: CountryCode;
  category: TenderCategory;
  annualValue: string;
  /** Notice deadline relative to the seed day; the end date is this plus the notice period. */
  deadlineInDays: number;
  noticeDays: number;
  termMonths: number;
  renewalTermMonths: number | null;
};

const CONTRACTS: ContractSeed[] = [
  { key: "skelloway", supplier: "Skelloway Data Systems", countryCode: "PL", category: "crm_tooling", annualValue: "420000.00", deadlineInDays: -21, noticeDays: 90, termMonths: 24, renewalTermMonths: 12 },
  { key: "brindlequay", supplier: "Brindlequay Creative", countryCode: "CZ", category: "creative", annualValue: "6800000.00", deadlineInDays: 12, noticeDays: 60, termMonths: 24, renewalTermMonths: null },
  { key: "tarnhollow", supplier: "Tarnhollow Productions", countryCode: "RO", category: "production", annualValue: "950000.00", deadlineInDays: 45, noticeDays: 30, termMonths: 12, renewalTermMonths: 12 },
  { key: "fenwarrow", supplier: "Fenwarrow Sports Rights", countryCode: "SK", category: "sponsorship", annualValue: "380000.00", deadlineInDays: 78, noticeDays: 90, termMonths: 36, renewalTermMonths: null },
  { key: "lindqvarn", supplier: "Lindqvarn Media", countryCode: "LT", category: "media_buying", annualValue: "520000.00", deadlineInDays: 110, noticeDays: 120, termMonths: 24, renewalTermMonths: 24 },
  { key: "corvillane", supplier: "Corvillane Studio", countryCode: "HR", category: "creative", annualValue: "210000.00", deadlineInDays: 165, noticeDays: 60, termMonths: 24, renewalTermMonths: null },
  { key: "pemberlin", supplier: "Pemberlin Event Production", countryCode: "ME", category: "production", annualValue: "95000.00", deadlineInDays: 220, noticeDays: 30, termMonths: 12, renewalTermMonths: null },
  { key: "ashkelmo", supplier: "Ashkelmo Sponsorship Partners", countryCode: "PL", category: "sponsorship", annualValue: "1900000.00", deadlineInDays: 300, noticeDays: 90, termMonths: 36, renewalTermMonths: 12 },
  { key: "morvenhal", supplier: "Morvenhal CRM", countryCode: "CZ", category: "crm_tooling", annualValue: "3200000.00", deadlineInDays: 420, noticeDays: 90, termMonths: 36, renewalTermMonths: 36 },
  { key: "ostrimere", supplier: "Ostrimere Media", countryCode: "RO", category: "media_buying", annualValue: "4100000.00", deadlineInDays: 540, noticeDays: 120, termMonths: 36, renewalTermMonths: null },
];

export function seedContracts(now: Date) {
  const today = todayInPrague(now);
  return CONTRACTS.map((c) => {
    const currency = countryCurrency(c.countryCode);
    const rate = SEED_FX.find((f) => f.currency === currency);
    if (!rate) throw new Error(`Seed FX rate missing for ${currency}`);
    const endDate = addDays(addDays(today, c.deadlineInDays), c.noticeDays);
    return {
      id: seedUuid(`contract:${c.key}`),
      supplier: c.supplier,
      countryCode: c.countryCode,
      category: c.category,
      annualValue: c.annualValue,
      currency,
      fxRatePerEur: rate.ratePerEur,
      fxDate: today,
      startDate: addDays(addMonths(endDate, -c.termMonths), 1),
      endDate,
      noticeDays: c.noticeDays,
      autoRenewal: c.renewalTermMonths !== null,
      renewalTermMonths: c.renewalTermMonths,
      archived: false,
      createdBy: SEED_BUYER_ID,
      updatedBy: SEED_BUYER_ID,
      updatedAt: now,
    };
  });
}
