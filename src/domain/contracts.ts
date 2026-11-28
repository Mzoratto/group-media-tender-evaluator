import type Decimal from "decimal.js";
import {
  addDays,
  daysBetween,
  deadlineBucket,
  dec,
  formatCalendarDate,
  noticeDeadline,
  toEur,
  type Currency,
  type DeadlineBucket,
  type EurConversion,
} from "@/domain/calc";
import { COUNTRY_CODES, countryCurrency, type CountryCode } from "@/domain/countries";
import { isCalendarDate, parseDecimal } from "@/domain/edit-rules";
import { TENDER_CATEGORIES, type TenderCategory } from "@/domain/tender-input";

// The contract tracker (slice 10), pure: the form, its validation, and what a contract means relative to today.
// The action date is the notice deadline: the end date minus the notice period. A contract that renews
// automatically renews the day after its end date unless notice was given by the deadline.

export const BUCKET_LABELS: Record<DeadlineBucket, string> = {
  passed: "Notice deadline passed",
  within_90: "Within 90 days",
  within_180: "91–180 days",
  later: "Later",
};

/** Status pills carry words as well as colour (D47); short, because they sit in a table column under the full heading. */
export const BUCKET_PILLS: Record<DeadlineBucket, { className: string; label: string }> = {
  passed: { className: "pill-warn", label: "Passed" },
  within_90: { className: "pill-warn", label: "Within 90 days" },
  within_180: { className: "pill-ask", label: "91–180 days" },
  later: { className: "pill-dark", label: "Later" },
};

export const MAX_NOTICE_DAYS = 365;
export const MAX_RENEWAL_MONTHS = 60;

/** What the form submits, as typed. */
export type RawContractForm = {
  supplier: string;
  countryCode: string;
  category: string;
  annualValue: string;
  fxRate: string;
  fxDate: string;
  startDate: string;
  endDate: string;
  noticeDays: string;
  autoRenewal: boolean;
  renewalTermMonths: string;
};

export type ContractInput = {
  supplier: string;
  countryCode: CountryCode;
  category: TenderCategory;
  /** Annual value in the country's currency, 2 decimals. */
  annualValue: string;
  currency: Currency;
  /** Local currency per 1 EUR, entered by the buyer; "1.000000" for EUR countries. */
  fxRatePerEur: string;
  fxDate: string;
  startDate: string;
  endDate: string;
  noticeDays: number;
  autoRenewal: boolean;
  /** Months each automatic renewal runs for; null when the contract does not renew automatically. */
  renewalTermMonths: number | null;
};

export type ContractErrors = Partial<Record<keyof RawContractForm, string>>;

const text = (form: FormData, name: string): string => String(form.get(name) ?? "");

export function readContractForm(form: FormData): RawContractForm {
  return {
    supplier: text(form, "supplier"),
    countryCode: text(form, "countryCode"),
    category: text(form, "category"),
    annualValue: text(form, "annualValue"),
    fxRate: text(form, "fxRate"),
    fxDate: text(form, "fxDate"),
    startDate: text(form, "startDate"),
    endDate: text(form, "endDate"),
    noticeDays: text(form, "noticeDays"),
    autoRenewal: form.get("autoRenewal") === "yes",
    renewalTermMonths: text(form, "renewalTermMonths"),
  };
}

function wholeNumber(input: string, min: number, max: number): number | null {
  const s = input.trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

/** `today` (the Prague calendar date) is the latest date an exchange rate may carry. */
export function validateContractInput(raw: RawContractForm, today: string): { ok: true; value: ContractInput } | { ok: false; errors: ContractErrors } {
  const errors: ContractErrors = {};
  const supplier = raw.supplier.trim().replace(/\s+/g, " ");
  if (supplier.length < 2 || supplier.length > 120) errors.supplier = "Enter the supplier's name, 2 to 120 characters.";

  const countryCode = (COUNTRY_CODES as readonly string[]).includes(raw.countryCode) ? (raw.countryCode as CountryCode) : null;
  if (!countryCode) errors.countryCode = "Choose a country.";
  const category = (TENDER_CATEGORIES as readonly string[]).includes(raw.category) ? (raw.category as TenderCategory) : null;
  if (!category) errors.category = "Choose a category.";
  const currency = countryCode ? countryCurrency(countryCode) : null;

  const value = parseDecimal(raw.annualValue, 2);
  if (!value || !value.greaterThan(0) || value.greaterThanOrEqualTo("1e15")) {
    errors.annualValue = `Enter the annual value${currency ? ` in ${currency}` : ""}, greater than 0, with up to 2 decimals.`;
  }

  let fxRatePerEur = "1.000000";
  let fxDate = today;
  if (currency && currency !== "EUR") {
    const rate = parseDecimal(raw.fxRate, 6);
    if (!rate || !rate.greaterThan(0)) errors.fxRate = `Enter the ${currency} per EUR rate, greater than 0, with up to 6 decimals.`;
    else fxRatePerEur = rate.toFixed(6);
    if (!isCalendarDate(raw.fxDate)) errors.fxDate = "Enter the date of the rate.";
    else if (raw.fxDate > today) errors.fxDate = "The rate date cannot be in the future.";
    else fxDate = raw.fxDate;
  }

  if (!isCalendarDate(raw.startDate)) errors.startDate = "Enter the start date.";
  if (!isCalendarDate(raw.endDate)) errors.endDate = "Enter the end date.";
  else if (isCalendarDate(raw.startDate) && raw.endDate <= raw.startDate) errors.endDate = "The end date must be after the start date.";

  const noticeDays = wholeNumber(raw.noticeDays, 0, MAX_NOTICE_DAYS);
  if (noticeDays === null) errors.noticeDays = `Enter the notice period in whole days, 0 to ${MAX_NOTICE_DAYS}.`;

  let renewalTermMonths: number | null = null;
  if (raw.autoRenewal) {
    renewalTermMonths = wholeNumber(raw.renewalTermMonths, 1, MAX_RENEWAL_MONTHS);
    if (renewalTermMonths === null) errors.renewalTermMonths = `Enter how long each renewal runs, in whole months, 1 to ${MAX_RENEWAL_MONTHS}.`;
  }

  if (Object.keys(errors).length > 0 || !countryCode || !category || !currency || !value || noticeDays === null) return { ok: false, errors };
  return {
    ok: true,
    value: {
      supplier,
      countryCode,
      category,
      annualValue: value.toFixed(2),
      currency,
      fxRatePerEur,
      fxDate,
      startDate: raw.startDate,
      endDate: raw.endDate,
      noticeDays,
      autoRenewal: raw.autoRenewal,
      renewalTermMonths,
    },
  };
}

/** The fields the timeline needs, as stored. */
export type ContractTerms = { endDate: string; noticeDays: number; autoRenewal: boolean; renewalTermMonths: number | null };

export type ContractTimeline = {
  deadline: string;
  /** Days from today to the deadline: negative once it has passed. */
  daysToDeadline: number;
  bucket: DeadlineBucket;
  /** The first day of the next term, for a contract that renews automatically. */
  renewsOn: string | null;
  /** The whole consequence in one sentence, e.g. "Notice deadline passed 21 days ago · renews automatically on 6 Feb 2027 for 12 months". */
  summary: string;
};

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** "in 12 days", "today", "21 days ago". */
export function relativeDays(days: number): string {
  if (days === 0) return "today";
  return days > 0 ? `in ${plural(days, "day")}` : `${plural(-days, "day")} ago`;
}

export function contractTimeline(c: ContractTerms, today: string): ContractTimeline {
  const deadline = noticeDeadline(c.endDate, c.noticeDays);
  const daysToDeadline = daysBetween(today, deadline);
  const renewsOn = c.autoRenewal ? addDays(c.endDate, 1) : null;
  const outcome =
    renewsOn && c.renewalTermMonths
      ? `renews automatically on ${formatCalendarDate(renewsOn)} for ${plural(c.renewalTermMonths, "month")}`
      : `ends on ${formatCalendarDate(c.endDate)}`;
  const when = daysToDeadline < 0 ? `passed ${relativeDays(daysToDeadline)}` : daysToDeadline === 0 ? "is today" : `${formatCalendarDate(deadline)}, ${relativeDays(daysToDeadline)}`;
  const condition = daysToDeadline >= 0 && renewsOn ? " unless notice is given by then" : "";
  return {
    deadline,
    daysToDeadline,
    bucket: deadlineBucket(deadline, today),
    renewsOn,
    summary: `Notice deadline ${when} · ${outcome}${condition}`,
  };
}

/** The annual value in EUR at the rate stored with the contract, with its formula. */
export function contractEur(annualValue: string | Decimal, currency: Currency, fxRatePerEur: string, fxDate: string): EurConversion {
  return toEur(dec(annualValue), { currency, ratePerEur: dec(fxRatePerEur), date: fxDate, source: "rate entered with the contract" });
}
