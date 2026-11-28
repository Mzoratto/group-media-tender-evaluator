import { z } from "zod";
import { CHANNELS, CURRENCIES, type Channel } from "@/domain/calc";

// Field keys and value schemas for extracted offer data. Values are JSON with decimal strings;
// `null` (stored as SQL NULL) means "not stated". Shared by seed fixtures, LLM output (slice 09), DB and UI.

const decimalString = z.string().regex(/^-?\d+(\.\d+)?$/, "decimal string");
const currency = z.enum(CURRENCIES);

const feeTerms = z.object({
  amount: decimalString,
  currency,
  tiers: z.array(z.object({ upToMedia: decimalString.nullable(), amount: decimalString })).min(1).nullable(),
});

export const FIELD_SCHEMAS = {
  pricing_model: z.enum(["commission", "fixed_fee", "retainer", "mixed"]),
  commission: z.object({
    mode: z.enum(["single", "marginal", "whole_volume", "not_stated"]),
    tiers: z.array(z.object({ upTo: decimalString.nullable(), ratePct: decimalString })).min(1),
  }),
  fixed_fee_annual: feeTerms,
  retainer_monthly: feeTerms,
  rebate_pass_back: z.object({
    policy: z.enum(["passed_back", "retained", "undisclosed", "none"]),
    passBackPct: decimalString.nullable(),
  }),
  cpm: z.object({ amount: decimalString, currency }),
  payment_days: z.number().int().min(0).max(365),
  termination: z.object({
    noticeDays: z.number().int().min(0).max(730).nullable(),
    autoRenewal: z.boolean(),
    autoRenewalTermMonths: z.number().int().min(1).max(60).nullable(),
  }),
  audit_rights: z.boolean(),
  ip_ownership: z.object({
    creative: z.enum(["client", "agency", "shared", "unclear"]),
    data: z.enum(["client", "agency", "shared", "unclear"]),
  }),
  rate_card: z.array(z.object({ role: z.string().min(1), dayRate: decimalString, currency })).min(1),
  proposed_team: z.array(z.string().min(1)).min(1),
  assumptions: z.array(z.string().min(1)).min(1),
  exclusions: z.array(z.string().min(1)).min(1),
} as const;

export type FieldValues = { [K in keyof typeof FIELD_SCHEMAS]: z.infer<(typeof FIELD_SCHEMAS)[K]> };

export type FieldKey = Exclude<keyof typeof FIELD_SCHEMAS, "cpm"> | `cpm.${Channel}`;

export const FIELD_LABELS: Record<string, string> = {
  pricing_model: "Pricing model",
  commission: "Commission",
  fixed_fee_annual: "Fixed fee (annual)",
  retainer_monthly: "Retainer (monthly)",
  rebate_pass_back: "Rebates",
  "cpm.tv": "CPM: TV",
  "cpm.online_video": "CPM: online video",
  "cpm.display": "CPM: display",
  "cpm.paid_social": "CPM: paid social",
  "cpm.ooh": "CPM: out-of-home",
  payment_days: "Payment terms",
  termination: "Term and termination",
  audit_rights: "Audit rights",
  ip_ownership: "Ownership of creative work and data",
  rate_card: "Rate card (day rates)",
  proposed_team: "Proposed team",
  assumptions: "Assumptions",
  exclusions: "Exclusions",
};

/** Display order on the comparison page: group-level terms first, then per-country pricing. */
export const GROUP_FIELD_ORDER: readonly string[] = [
  "pricing_model",
  "rebate_pass_back",
  "payment_days",
  "termination",
  "audit_rights",
  "ip_ownership",
  "rate_card",
  "proposed_team",
  "assumptions",
  "exclusions",
];
export const COUNTRY_FIELD_ORDER: readonly string[] = [
  "commission",
  "fixed_fee_annual",
  "retainer_monthly",
  ...CHANNELS.map((c) => `cpm.${c}`),
];

export function isFieldKey(key: string): key is FieldKey {
  if (key.startsWith("cpm.")) return (CHANNELS as readonly string[]).includes(key.slice(4));
  return key in FIELD_SCHEMAS && key !== "cpm";
}

function schemaFor(key: FieldKey): z.ZodType {
  return key.startsWith("cpm.") ? FIELD_SCHEMAS.cpm : FIELD_SCHEMAS[key as Exclude<FieldKey, `cpm.${Channel}`>];
}

/** Validates a stored or extracted value. Throws with the field key on a bad shape. */
export function parseFieldValue<K extends FieldKey>(
  key: K,
  value: unknown,
): K extends `cpm.${Channel}` ? FieldValues["cpm"] : FieldValues[Exclude<K, `cpm.${Channel}`>] {
  const result = schemaFor(key).safeParse(value);
  if (!result.success) throw new Error(`Invalid value for offer field ${key}: ${result.error.message}`);
  return result.data as never;
}

/**
 * The fields the cost model reads (src/domain/offer-terms.ts: buildCountryTerms, buildGroupFees). Confirming or
 * correcting one of them, a revised figure included, is a procurement-role action; other fields are not affected.
 */
const COST_FIELD_KEYS: ReadonlySet<string> = new Set(["pricing_model", "commission", "fixed_fee_annual", "retainer_monthly", "rebate_pass_back"]);

export function feedsCostModel(key: string): boolean {
  return COST_FIELD_KEYS.has(key) || key.startsWith("cpm.");
}

export const COST_FIELD_LOCK_REASON =
  "Only the procurement role confirms or corrects figures that feed the cost model (pricing model, commission, fees, retainer, rebates, CPMs). Add a comment for procurement instead.";
