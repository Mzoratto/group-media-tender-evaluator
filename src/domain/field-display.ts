import { dec, formatDecimal, formatMoney, formatPct } from "@/domain/calc";
import { isFieldKey, parseFieldValue, type FieldValues } from "@/domain/offer-fields";
import { PRICING_MODEL_LABELS } from "@/domain/labels";

/** A stored value in plain words for the comparison and review screens. Null is "not stated". */
export function describeFieldValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return "not stated";
  if (!isFieldKey(key)) return JSON.stringify(value);
  if (key.startsWith("cpm.")) {
    const v = parseFieldValue(key, value) as FieldValues["cpm"];
    return formatMoney(dec(v.amount), v.currency);
  }
  switch (key) {
    case "pricing_model": {
      const v = parseFieldValue(key, value);
      return PRICING_MODEL_LABELS[v] ?? v;
    }
    case "commission": {
      const v = parseFieldValue(key, value);
      const bands = v.tiers.map((t, i) =>
        t.upTo === null
          ? `${i === 0 ? "" : "then "}${formatPct(dec(t.ratePct))}${i === 0 ? "" : " above"}`
          : `${formatPct(dec(t.ratePct))} up to ${formatDecimal(dec(t.upTo), 2)}`,
      );
      const mode = { single: "", marginal: " (marginal bands)", whole_volume: " (rate of the band applies to all volume)", not_stated: " (tier mode not stated)" }[v.mode];
      return `${bands.join(", ")}${mode}`;
    }
    case "fixed_fee_annual":
    case "retainer_monthly": {
      const v = parseFieldValue(key, value);
      const unit = key === "retainer_monthly" ? "per month" : "per year";
      if (!v.tiers) return `${formatMoney(dec(v.amount), v.currency)} ${unit}`;
      const tiers = v.tiers.map((t) =>
        t.upToMedia === null
          ? `${formatMoney(dec(t.amount), v.currency)} above`
          : `${formatMoney(dec(t.amount), v.currency)} up to ${formatMoney(dec(t.upToMedia), v.currency)} media cost`,
      );
      return `${tiers.join(", ")} ${unit} (volume tiers)`;
    }
    case "rebate_pass_back": {
      const v = parseFieldValue(key, value);
      if (v.policy === "retained") return "Retained by the agency";
      if (v.policy === "undisclosed") return "Undisclosed";
      if (v.policy === "none") return "No volume rebates received";
      return v.passBackPct === null ? "Passed back, amount not quantified" : `${formatPct(dec(v.passBackPct))} of media cost passed back`;
    }
    case "payment_days":
      return `${parseFieldValue(key, value)} days`;
    case "termination": {
      const v = parseFieldValue(key, value);
      const notice = v.noticeDays === null ? "notice period not stated" : `${v.noticeDays} days' notice`;
      const renewal = v.autoRenewal
        ? `renews automatically${v.autoRenewalTermMonths ? ` for ${v.autoRenewalTermMonths} months` : ""}`
        : "no automatic renewal";
      return `${notice}; ${renewal}`;
    }
    case "audit_rights":
      return parseFieldValue(key, value) ? "Yes" : "No";
    case "ip_ownership": {
      const v = parseFieldValue(key, value);
      return `Creative: ${v.creative} · Data: ${v.data}`;
    }
    case "rate_card":
      return parseFieldValue(key, value)
        .map((r) => `${r.role}: ${formatMoney(dec(r.dayRate), r.currency)} per day`)
        .join("; ");
    case "proposed_team":
    case "assumptions":
    case "exclusions":
      return parseFieldValue(key, value).join("; ");
    default:
      // CPM keys are handled above; TypeScript cannot narrow template-literal keys through startsWith.
      return JSON.stringify(value);
  }
}
