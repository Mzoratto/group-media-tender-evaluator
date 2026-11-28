import type Decimal from "decimal.js";
import { CHANNELS, ZERO, type Channel, type Currency } from "@/domain/calc";
import { COUNTRY_CODES, countryCurrency, type CountryCode } from "@/domain/countries";
import { isCalendarDate, parseDecimal } from "@/domain/edit-rules";

// The tender setup form (slice 08), pure: reading the submitted form and validating it. The server action and the
// database layer trust only what validateTenderInput returns. There is no sample flag: new tenders are never
// samples (D22); only the seed sets it, so nothing here reads one.

export const TENDER_TYPES = ["rfq", "rfp", "pitch_brief"] as const;
export type TenderType = (typeof TENDER_TYPES)[number];
export const TENDER_CATEGORIES = ["media_buying", "creative", "production", "sponsorship", "crm_tooling"] as const;
export type TenderCategory = (typeof TENDER_CATEGORIES)[number];
export const CRITERION_KINDS = ["commercial", "quality"] as const;
export const CRITERION_METHODS = ["price_formula", "hand_scored"] as const;

/** D49: stored, clearly fictional reference. */
export const REFERENCE_PATTERN = /^DEMO-\d{4}-\d{2}$/;

/** What the form submits, as typed. Countries: only the ticked ones. */
export type RawTenderForm = {
  reference: string;
  title: string;
  type: string;
  category: string;
  contractMonths: string;
  paymentDays: string;
  noticeDays: string;
  auditRights: boolean;
  baselineEur: string;
  baselineLabel: string;
  criteriaFixedOn: string;
  countries: { code: string; budget: string; split: Partial<Record<string, string>> }[];
  fx: Partial<Record<string, { rate: string; date: string; source: string }>>;
  criteria: { id: string; name: string; description: string; kind: string; method: string; weight: string }[];
};

export type TenderCountryInput = { code: CountryCode; currency: Currency; budget: string; split: Record<Channel, string> };
export type TenderFxInput = { currency: Currency; ratePerEur: string; rateDate: string; sourceLabel: string };
export type CriterionInput = {
  /** The existing criterion when editing; null for a new one. */
  id: string | null;
  name: string;
  description: string;
  kind: (typeof CRITERION_KINDS)[number];
  method: (typeof CRITERION_METHODS)[number];
  weight: number;
};

export type TenderInput = {
  reference: string;
  title: string;
  type: TenderType;
  category: TenderCategory;
  contractMonths: number;
  requestedPaymentDays: number;
  maxNoticeDays: number;
  auditRightsRequired: boolean;
  savingsBaselineEur: string;
  savingsBaselineLabel: string;
  criteriaFixedOn: string;
  countries: TenderCountryInput[];
  /** One rate per non-EUR currency in scope; EUR is always 1. */
  fx: TenderFxInput[];
  criteria: CriterionInput[];
};

/** Errors by field name, as the form names its inputs ("split.CZ", "criteria.2.name", "fx.CZK.rate"). */
export type TenderErrors = Record<string, string>;

const text = (form: FormData, name: string): string => String(form.get(name) ?? "");

export function readTenderForm(form: FormData): RawTenderForm {
  const ticked = new Set(form.getAll("countries").map(String));
  const countries = COUNTRY_CODES.filter((c) => ticked.has(c)).map((code) => ({
    code,
    budget: text(form, `budget.${code}`),
    split: Object.fromEntries(CHANNELS.map((ch) => [ch, text(form, `split.${code}.${ch}`)])),
  }));
  const currencies = new Set(countries.map((c) => countryCurrency(c.code)).filter((c) => c !== "EUR"));
  const fx = Object.fromEntries(
    [...currencies].map((cur) => [cur, { rate: text(form, `fx.${cur}.rate`), date: text(form, `fx.${cur}.date`), source: text(form, `fx.${cur}.source`) }]),
  );
  const criteria: RawTenderForm["criteria"] = [];
  for (let i = 0; form.has(`criteria.${i}.name`); i++) {
    criteria.push({
      id: text(form, `criteria.${i}.id`),
      name: text(form, `criteria.${i}.name`),
      description: text(form, `criteria.${i}.description`),
      kind: text(form, `criteria.${i}.kind`),
      method: text(form, `criteria.${i}.method`),
      weight: text(form, `criteria.${i}.weight`),
    });
  }
  return {
    reference: text(form, "reference").trim().toUpperCase(),
    title: text(form, "title"),
    type: text(form, "type"),
    category: text(form, "category"),
    contractMonths: text(form, "contractMonths"),
    paymentDays: text(form, "paymentDays"),
    noticeDays: text(form, "noticeDays"),
    auditRights: form.get("auditRights") === "yes",
    baselineEur: text(form, "baselineEur"),
    baselineLabel: text(form, "baselineLabel"),
    criteriaFixedOn: text(form, "criteriaFixedOn"),
    countries,
    fx,
    criteria,
  };
}

function wholeNumber(input: string, min: number, max: number): number | null {
  const s = input.trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

const sum = (values: readonly Decimal[]): Decimal => values.reduce((a, b) => a.plus(b), ZERO);
const isOneOf = <T extends string>(list: readonly T[], v: string): v is T => (list as readonly string[]).includes(v);

/** `today` (YYYY-MM-DD): neither the criteria date nor a rate date may be later. */
export function validateTenderInput(raw: RawTenderForm, today: string): { ok: true; value: TenderInput } | { ok: false; errors: TenderErrors } {
  const errors: TenderErrors = {};

  if (!REFERENCE_PATTERN.test(raw.reference)) errors.reference = "Enter a reference as DEMO-YYYY-NN, for example DEMO-2027-02.";
  const title = raw.title.trim().replace(/\s+/g, " ");
  if (title.length < 5 || title.length > 160) errors.title = "Enter a title of 5 to 160 characters.";
  if (!isOneOf(TENDER_TYPES, raw.type)) errors.type = "Choose RFQ, RFP or agency pitch brief.";
  if (!isOneOf(TENDER_CATEGORIES, raw.category)) errors.category = "Choose a category.";

  const contractMonths = wholeNumber(raw.contractMonths, 1, 60);
  if (contractMonths === null) errors.contractMonths = "Enter a contract length of 1 to 60 months.";
  const paymentDays = wholeNumber(raw.paymentDays, 0, 180);
  if (paymentDays === null) errors.paymentDays = "Enter payment terms of 0 to 180 days.";
  const noticeDays = wholeNumber(raw.noticeDays, 0, 365);
  if (noticeDays === null) errors.noticeDays = "Enter a notice period of 0 to 365 days.";

  const baseline = parseDecimal(raw.baselineEur, 2);
  if (!baseline || baseline.isNegative()) errors.baselineEur = "Enter a savings baseline in EUR of 0 or more, with up to 2 decimals.";
  const baselineLabel = raw.baselineLabel.trim();
  if (baselineLabel.length < 3 || baselineLabel.length > 120) errors.baselineLabel = "Describe the baseline in 3 to 120 characters.";

  if (!isCalendarDate(raw.criteriaFixedOn)) errors.criteriaFixedOn = "Enter the date the criteria were fixed as YYYY-MM-DD.";
  else if (raw.criteriaFixedOn > today) errors.criteriaFixedOn = "Criteria cannot be fixed on a future date.";

  // Countries: a budget in local currency and a channel split that sums to exactly 100.
  const countries: TenderCountryInput[] = [];
  if (raw.countries.length === 0) errors.countries = "Choose at least one country.";
  for (const c of raw.countries) {
    if (!isOneOf(COUNTRY_CODES, c.code)) {
      errors.countries = `Unknown country ${c.code}.`;
      continue;
    }
    const currency = countryCurrency(c.code);
    const budget = parseDecimal(c.budget, 2);
    if (!budget || !budget.greaterThan(0)) errors[`budget.${c.code}`] = `Enter a budget in ${currency} greater than 0, with up to 2 decimals.`;
    const split = {} as Record<Channel, string>;
    const parts: Decimal[] = [];
    let splitOk = true;
    for (const ch of CHANNELS) {
      const v = parseDecimal(c.split[ch] ?? "", 2);
      if (!v || v.isNegative() || v.greaterThan(100)) splitOk = false;
      else {
        split[ch] = v.toFixed(2);
        parts.push(v);
      }
    }
    if (!splitOk) errors[`split.${c.code}`] = "Enter each channel's share as 0 to 100 with up to 2 decimals.";
    else if (!sum(parts).equals(100)) errors[`split.${c.code}`] = `The channel split must sum to 100; it sums to ${sum(parts).toFixed(2)}.`;
    if (budget && splitOk) countries.push({ code: c.code, currency, budget: budget.toFixed(2), split });
  }

  // FX: one rate per non-EUR currency in scope.
  const fx: TenderFxInput[] = [];
  const currencies = [...new Set(raw.countries.filter((c) => isOneOf(COUNTRY_CODES, c.code)).map((c) => countryCurrency(c.code)))].filter((c) => c !== "EUR");
  for (const currency of currencies) {
    const r = raw.fx[currency] ?? { rate: "", date: "", source: "" };
    const rate = parseDecimal(r.rate, 6);
    if (!rate || !rate.greaterThan(0)) errors[`fx.${currency}.rate`] = `Enter a ${currency} rate per EUR greater than 0, with up to 6 decimals.`;
    if (!isCalendarDate(r.date)) errors[`fx.${currency}.date`] = "Enter the rate date as YYYY-MM-DD.";
    else if (r.date > today) errors[`fx.${currency}.date`] = "The rate date cannot be in the future.";
    const source = r.source.trim();
    if (source.length < 1 || source.length > 80) errors[`fx.${currency}.source`] = "Enter a source label of 1 to 80 characters.";
    if (rate && rate.greaterThan(0)) fx.push({ currency, ratePerEur: rate.toFixed(6), rateDate: r.date, sourceLabel: source });
  }

  // Criteria: integer weights summing to 100; exactly one price criterion (commercial, scored by formula).
  const criteria: CriterionInput[] = [];
  const names = new Set<string>();
  raw.criteria.forEach((c, i) => {
    const name = c.name.trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 80) errors[`criteria.${i}.name`] = "Enter a name of 2 to 80 characters.";
    else if (names.has(name.toLowerCase())) errors[`criteria.${i}.name`] = "Each criterion needs its own name.";
    names.add(name.toLowerCase());
    const description = c.description.trim();
    if (description.length > 300) errors[`criteria.${i}.description`] = "Keep the description to 300 characters.";
    if (!isOneOf(CRITERION_KINDS, c.kind)) errors[`criteria.${i}.kind`] = "Choose commercial or quality.";
    if (!isOneOf(CRITERION_METHODS, c.method)) errors[`criteria.${i}.method`] = "Choose price formula or hand-scored.";
    const weight = wholeNumber(c.weight, 1, 100);
    if (weight === null) errors[`criteria.${i}.weight`] = "Enter a whole-number weight of 1 to 100.";
    if (isOneOf(CRITERION_KINDS, c.kind) && isOneOf(CRITERION_METHODS, c.method) && weight !== null) {
      criteria.push({ id: c.id.trim() || null, name, description, kind: c.kind, method: c.method, weight });
    }
  });
  if (raw.criteria.length === 0) errors.criteria = "Add the evaluation criteria.";
  else {
    const weights = raw.criteria.map((c) => wholeNumber(c.weight, 1, 100));
    const total = weights.reduce<number>((a, w) => a + (w ?? 0), 0);
    const prices = raw.criteria.filter((c) => c.method === "price_formula");
    if (weights.every((w) => w !== null) && total !== 100) errors.criteria = `The weights must sum to 100; they sum to ${total}.`;
    else if (prices.length !== 1) errors.criteria = `Exactly one criterion is scored by the price formula; ${prices.length === 0 ? "none is" : `${prices.length} are`}.`;
    else if (prices[0].kind !== "commercial") errors.criteria = "The price criterion must be commercial.";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      reference: raw.reference,
      title,
      type: raw.type as TenderType,
      category: raw.category as TenderCategory,
      contractMonths: contractMonths as number,
      requestedPaymentDays: paymentDays as number,
      maxNoticeDays: noticeDays as number,
      auditRightsRequired: raw.auditRights,
      savingsBaselineEur: (baseline as Decimal).toFixed(2),
      savingsBaselineLabel: baselineLabel,
      criteriaFixedOn: raw.criteriaFixedOn,
      countries,
      fx,
      criteria,
    },
  };
}

/** The next free reference for a year: DEMO-2027-02 when DEMO-2027-00 and -01 exist. */
export function nextReference(existing: readonly string[], year: number): string {
  const used = existing.filter((r) => r.startsWith(`DEMO-${year}-`)).map((r) => Number(r.slice(-2)));
  const next = used.length === 0 ? 1 : Math.max(...used) + 1;
  return `DEMO-${year}-${String(Math.min(next, 99)).padStart(2, "0")}`;
}

/** The running total of a channel split as typed, for the form's live sum; null while a share is not a number. */
export function splitTotal(values: readonly string[]): Decimal | null {
  const parsed = values.map((v) => parseDecimal(v, 2));
  return parsed.every((v): v is Decimal => v !== null) ? sum(parsed) : null;
}
