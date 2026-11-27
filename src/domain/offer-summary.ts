import { dec, formatMoney, formatPct } from "@/domain/calc";
import { PRICING_MODEL_LABELS } from "@/domain/labels";

// One-line summaries of an offer's pricing, so offers are comparable at a glance (offers tab, overview).

export type SummaryField = { fieldKey: string; countryCode: string | null; value: unknown };

type Commission = { mode: string; tiers: { upTo: string | null; ratePct: string }[] };
type Fee = { amount: string; currency: string; tiers: unknown[] | null };

const MODE_LABELS: Record<string, string> = {
  marginal: "marginal bands",
  whole_volume: "whole volume",
  not_stated: "tier mode not stated",
};

const find = (fields: SummaryField[], key: string, country: string | null) => fields.find((f) => f.fieldKey === key && f.countryCode === country);

function commissionText(value: unknown): string {
  const c = value as Commission;
  const first = [...c.tiers].sort((a, b) => (a.upTo === null ? 1 : b.upTo === null ? -1 : dec(a.upTo).comparedTo(dec(b.upTo))))[0];
  const rate = formatPct(dec(first.ratePct), 2);
  return c.tiers.length > 1 ? `Commission ${rate} first tier (${MODE_LABELS[c.mode] ?? c.mode})` : `Commission ${rate}`;
}

function feeText(value: unknown, label: string, period: string): string {
  const f = value as Fee;
  return `${label} ${formatMoney(dec(f.amount), f.currency)} ${period}${f.tiers ? " (tiered)" : ""}`;
}

const PARTS = [
  { key: "commission", text: commissionText },
  { key: "fixed_fee_annual", text: (v: unknown) => feeText(v, "Fixed fee", "a year") },
  { key: "retainer_monthly", text: (v: unknown) => feeText(v, "Retainer", "a month") },
] as const;

const MODEL_PARTS: Record<string, string[]> = {
  commission: ["commission"],
  fixed_fee: ["fixed_fee_annual"],
  retainer: ["retainer_monthly"],
  mixed: ["commission", "fixed_fee_annual", "retainer_monthly"],
};

/** "Commission 4.50% first tier (marginal bands)", "Fixed fee 600,000.00 PLN a year", "Retainer 2,500.00 EUR a month". */
export function countryHeadline(fields: SummaryField[], country: string): string {
  const model = find(fields, "pricing_model", null)?.value;
  const stated = PARTS.flatMap((p) => {
    const f = find(fields, p.key, country) ?? find(fields, p.key, null);
    return f && f.value !== null ? [p.text(f.value)] : [];
  });
  if (typeof model !== "string" || !MODEL_PARTS[model]) {
    return stated.length > 0 ? `Pricing model not stated · ${stated.join(" + ")}` : "Pricing model not stated";
  }
  if (model === "mixed") return stated.length > 0 ? `Mixed: ${stated.join(" + ")}` : "Mixed: nothing stated";
  const part = PARTS.find((p) => p.key === MODEL_PARTS[model][0]);
  const f = part && (find(fields, part.key, country) ?? find(fields, part.key, null));
  if (!part || !f || f.value === null) return `${PRICING_MODEL_LABELS[model]}: not stated`;
  return part.text(f.value);
}

/** The offer across its countries: the shared headline when every country has the same terms, else the model and "per country". */
export function offerHeadline(fields: SummaryField[], countries: string[]): string {
  const lines = countries.map((c) => countryHeadline(fields, c));
  if (lines.length === 1) return lines[0];
  if (lines.every((l) => l === lines[0])) return `${lines[0]} in ${lines.length === 2 ? "both" : `all ${lines.length}`} countries`;
  const model = find(fields, "pricing_model", null)?.value;
  const label = typeof model === "string" ? (PRICING_MODEL_LABELS[model] ?? model) : "Pricing";
  return `${label}, set per country in local currency (${countries.length} countries)`;
}
