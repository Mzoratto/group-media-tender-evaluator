import { CURRENCIES, dec, type Currency } from "@/domain/calc";
import { FIELD_SCHEMAS, isFieldKey, parseFieldValue, type FieldValues } from "@/domain/offer-fields";

// Correction forms for extracted fields (pure). Each field kind has a plain form, never raw JSON;
// the parsed value is checked against the field's schema before it is saved.

export type FieldFormKind =
  | "amount"
  | "fee"
  | "days"
  | "yes_no"
  | "pricing_model"
  | "termination"
  | "ip"
  | "rebate"
  | "commission"
  | "rate_card"
  | "lines";

export function fieldFormKind(key: string): FieldFormKind {
  if (key.startsWith("cpm.")) return "amount";
  if (key === "fixed_fee_annual" || key === "retainer_monthly") return "fee";
  switch (key) {
    case "payment_days":
      return "days";
    case "audit_rights":
      return "yes_no";
    case "pricing_model":
      return "pricing_model";
    case "termination":
      return "termination";
    case "ip_ownership":
      return "ip";
    case "rebate_pass_back":
      return "rebate";
    case "commission":
      return "commission";
    case "rate_card":
      return "rate_card";
    default:
      return "lines";
  }
}

export type CorrectionInput = Record<string, string | undefined>;
export type Correction = { value: unknown; reason: string };
export type ParsedCorrection = { ok: true; value: Correction } | { ok: false; errors: Record<string, string> };

const NUMBER = /^\d+(\.\d+)?$/;
const cleanNumber = (s: string | undefined): string => (s ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
const lines = (s: string | undefined): string[] =>
  (s ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

function wholeNumber(s: string | undefined, min: number, max: number): number | null {
  const v = cleanNumber(s);
  if (!/^\d+$/.test(v)) return null;
  const n = Number(v);
  return n >= min && n <= max ? n : null;
}

type ValueResult = { ok: true; value: unknown } | { ok: false; errors: Record<string, string> };

function parseValue(key: string, input: CorrectionInput, ctx: { currency: Currency }): ValueResult {
  const fail = (name: string, message: string): ValueResult => ({ ok: false, errors: { [name]: message } });
  switch (fieldFormKind(key)) {
    case "amount": {
      const v = cleanNumber(input.amount);
      if (!NUMBER.test(v)) return fail("amount", `Enter an amount in ${ctx.currency} of 0 or more.`);
      return { ok: true, value: { amount: dec(v).toFixed(2), currency: ctx.currency } };
    }
    case "fee": {
      const v = cleanNumber(input.amount);
      if (!NUMBER.test(v)) return fail("amount", `Enter an amount in ${ctx.currency} of 0 or more.`);
      // Volume tiers: "<fee> up to <media cost>" per line, last line "<fee> above". Empty = flat fee.
      const tiers: { upToMedia: string | null; amount: string }[] = [];
      for (const line of lines(input.tiers)) {
        const m = /^([\d\s.,\u00a0]+?)\s+(?:up to\s+([\d\s.,\u00a0]+)|above)$/i.exec(line);
        const fee = m ? cleanNumber(m[1]) : "";
        const upTo = m?.[2] === undefined ? null : cleanNumber(m[2]);
        if (!m || !NUMBER.test(fee) || (upTo !== null && !NUMBER.test(upTo))) {
          return fail("tiers", `Cannot read "${line}". Write one tier per line: "480000 up to 20000000", last line "640000 above".`);
        }
        tiers.push({ upToMedia: upTo, amount: fee });
      }
      if (tiers.length > 0 && (tiers.at(-1)?.upToMedia !== null || tiers.slice(0, -1).some((t) => t.upToMedia === null))) {
        return fail("tiers", 'Tiers need a last line "<fee> above" and only that line without a media amount.');
      }
      return { ok: true, value: { amount: dec(v).toFixed(2), currency: ctx.currency, tiers: tiers.length > 0 ? tiers : null } };
    }
    case "days": {
      const n = wholeNumber(input.days, 0, 365);
      return n === null ? fail("days", "Enter whole days between 0 and 365.") : { ok: true, value: n };
    }
    case "yes_no":
      if (input.answer !== "yes" && input.answer !== "no") return fail("answer", "Choose yes or no.");
      return { ok: true, value: input.answer === "yes" };
    case "pricing_model":
      return { ok: true, value: input.choice };
    case "termination": {
      const blankNotice = cleanNumber(input.noticeDays) === "";
      const notice = blankNotice ? null : wholeNumber(input.noticeDays, 0, 730);
      if (!blankNotice && notice === null) return fail("noticeDays", "Enter whole days between 0 and 730, or leave empty if not stated.");
      const autoRenewal = input.autoRenewal === "yes";
      const blankTerm = cleanNumber(input.autoRenewalTermMonths) === "";
      const term = !autoRenewal || blankTerm ? null : wholeNumber(input.autoRenewalTermMonths, 1, 60);
      if (autoRenewal && !blankTerm && term === null) return fail("autoRenewalTermMonths", "Enter whole months between 1 and 60.");
      return { ok: true, value: { noticeDays: notice, autoRenewal, autoRenewalTermMonths: term } };
    }
    case "ip":
      return { ok: true, value: { creative: input.creative, data: input.data } };
    case "rebate": {
      const pct = cleanNumber(input.passBackPct);
      if (input.policy === "passed_back" && pct !== "" && !NUMBER.test(pct)) return fail("passBackPct", "Enter a percentage, or leave empty.");
      return { ok: true, value: { policy: input.policy, passBackPct: input.policy === "passed_back" && pct !== "" ? pct : null } };
    }
    case "commission": {
      const tiers: { upTo: string | null; ratePct: string }[] = [];
      for (const line of lines(input.bands)) {
        const m = /^([\d.,]+)\s*%\s*(?:up to\s+([\d\s.,\u00a0]+)|above)$/i.exec(line);
        if (!m || !NUMBER.test(cleanNumber(m[1])) || (m[2] !== undefined && !NUMBER.test(cleanNumber(m[2])))) {
          return fail("bands", `Cannot read "${line}". Write one band per line: "4.5% up to 25000000", last line "3% above".`);
        }
        tiers.push({ upTo: m[2] === undefined ? null : cleanNumber(m[2]), ratePct: cleanNumber(m[1]) });
      }
      if (tiers.length === 0 || tiers.at(-1)?.upTo !== null || tiers.slice(0, -1).some((t) => t.upTo === null)) {
        return fail("bands", 'Bands need a last line "<rate>% above" and only that line without an amount.');
      }
      const mode = tiers.length === 1 ? "single" : input.mode;
      return { ok: true, value: { mode, tiers } };
    }
    case "rate_card": {
      const rows: FieldValues["rate_card"] = [];
      for (const line of lines(input.lines)) {
        const m = /^(.+?):\s*([\d\s.,\u00a0]+)\s+([A-Z]{3})$/.exec(line);
        const amount = m ? cleanNumber(m[2]) : "";
        if (!m || !NUMBER.test(amount) || !(CURRENCIES as readonly string[]).includes(m[3])) {
          return fail("lines", `Cannot read "${line}". Write one role per line: "Media planner: 650 EUR".`);
        }
        rows.push({ role: m[1].trim(), dayRate: amount, currency: m[3] as Currency });
      }
      return { ok: true, value: rows };
    }
    case "lines":
      return { ok: true, value: lines(input.lines) };
  }
}

export function parseCorrection(key: string, input: CorrectionInput, ctx: { currency: Currency }): ParsedCorrection {
  const reason = (input.reason ?? "").trim();
  const errors: Record<string, string> = {};
  if (reason.length < 3 || reason.length > 500) errors.reason = "Say why the value is corrected (3 to 500 characters).";
  if (!isFieldKey(key)) return { ok: false, errors: { ...errors, value: `Unknown field ${key}.` } };

  let value: unknown = null;
  if (input.notStated !== "on") {
    const parsed = parseValue(key, input, ctx);
    if (!parsed.ok) Object.assign(errors, parsed.errors);
    else {
      try {
        value = parseFieldValue(key, parsed.value);
      } catch {
        errors.value = "This value is not valid for the field.";
      }
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { value, reason } };
}

/** The form fields pre-filled from the current value, so a correction starts from what is there. */
export function fieldFormDefaults(key: string, value: unknown): Record<string, string> {
  if (value === null || value === undefined || !isFieldKey(key)) return { notStated: "on" };
  const v = value as never;
  switch (fieldFormKind(key)) {
    case "amount":
      return { amount: (v as { amount: string }).amount };
    case "fee": {
      const f = v as FieldValues["fixed_fee_annual"];
      return {
        amount: f.amount,
        tiers: (f.tiers ?? []).map((t) => (t.upToMedia === null ? `${t.amount} above` : `${t.amount} up to ${t.upToMedia}`)).join("\n"),
      };
    }
    case "days":
      return { days: String(v) };
    case "yes_no":
      return { answer: v ? "yes" : "no" };
    case "pricing_model":
      return { choice: v };
    case "termination": {
      const t = v as FieldValues["termination"];
      return {
        noticeDays: t.noticeDays === null ? "" : String(t.noticeDays),
        autoRenewal: t.autoRenewal ? "yes" : "no",
        autoRenewalTermMonths: t.autoRenewalTermMonths === null ? "" : String(t.autoRenewalTermMonths),
      };
    }
    case "ip":
      return { ...(v as FieldValues["ip_ownership"]) };
    case "rebate": {
      const r = v as FieldValues["rebate_pass_back"];
      return { policy: r.policy, passBackPct: r.passBackPct ?? "" };
    }
    case "commission": {
      const c = v as FieldValues["commission"];
      return {
        mode: c.mode === "single" ? "marginal" : c.mode,
        bands: c.tiers.map((t) => (t.upTo === null ? `${t.ratePct}% above` : `${t.ratePct}% up to ${t.upTo}`)).join("\n"),
      };
    }
    case "rate_card":
      return { lines: (v as FieldValues["rate_card"]).map((r) => `${r.role}: ${r.dayRate} ${r.currency}`).join("\n") };
    case "lines":
      return { lines: (v as string[]).join("\n") };
  }
}

export const PRICING_MODEL_CHOICES = FIELD_SCHEMAS.pricing_model.options;
export const OWNERSHIP_CHOICES = FIELD_SCHEMAS.ip_ownership.shape.creative.options;
export const REBATE_POLICY_CHOICES = FIELD_SCHEMAS.rebate_pass_back.shape.policy.options;
export const TIER_MODE_CHOICES = ["marginal", "whole_volume", "not_stated"] as const;
