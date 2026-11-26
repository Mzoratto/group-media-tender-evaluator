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
};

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
