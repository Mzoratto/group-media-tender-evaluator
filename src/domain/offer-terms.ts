import Decimal from "decimal.js";
import {
  CHANNELS,
  dec,
  type Avail,
  type Channel,
  type CommissionTerms,
  type Currency,
  type FeeTerms,
  type GroupFee,
  type OfferCountryTerms,
  type RebateTerms,
} from "@/domain/calc";
import { parseFieldValue, type FieldKey, type FieldValues } from "@/domain/offer-fields";

// Maps stored offer fields to calc inputs. A field counts only when confirmed or corrected;
// missing rows and stored nulls are "not stated". Nothing is filled from the benchmark.

export type StoredField = { countryCode: string | null; fieldKey: string; value: unknown; reviewStatus: string };

function find(rows: StoredField[], countryCode: string | null, key: string): StoredField | undefined {
  return rows.find((r) => r.countryCode === countryCode && r.fieldKey === key);
}

function avail<K extends FieldKey, T>(
  row: StoredField | undefined,
  key: K,
  convert: (value: K extends `cpm.${Channel}` ? FieldValues["cpm"] : FieldValues[Exclude<K, `cpm.${Channel}`>]) => Avail<T>,
): Avail<T> {
  if (!row || row.value === null || row.value === undefined) return { ok: false, reason: "not_stated" };
  if (row.reviewStatus !== "confirmed" && row.reviewStatus !== "corrected") return { ok: false, reason: "pending_review" };
  return convert(parseFieldValue(key, row.value));
}

const nullableDec = (v: string | null): Decimal | null => (v === null ? null : dec(v));

const toFee = (v: FieldValues["fixed_fee_annual"]): Avail<FeeTerms> => ({
  ok: true,
  value: {
    amount: dec(v.amount),
    currency: v.currency,
    tiers: v.tiers?.map((t) => ({ upToMedia: nullableDec(t.upToMedia), amount: dec(t.amount) })) ?? null,
  },
});

export function buildCountryTerms(rows: StoredField[], countryCode: string, currency: Currency): OfferCountryTerms {
  const countryOrGroup = (key: string): StoredField | undefined => find(rows, countryCode, key) ?? find(rows, null, key);

  const cpms = {} as Record<Channel, Avail<Decimal>>;
  for (const channel of CHANNELS) {
    cpms[channel] = avail(find(rows, countryCode, `cpm.${channel}`), `cpm.${channel}`, (v) =>
      v.currency === currency ? { ok: true, value: dec(v.amount) } : { ok: false, reason: "currency_mismatch" },
    );
  }

  const countryFee = find(rows, countryCode, "fixed_fee_annual") ?? find(rows, countryCode, "retainer_monthly");
  const groupFee = find(rows, null, "fixed_fee_annual") ?? find(rows, null, "retainer_monthly");

  return {
    pricingModel: avail(countryOrGroup("pricing_model"), "pricing_model", (v) => ({ ok: true, value: v })),
    feeScope: !countryFee && groupFee ? "group" : "per_country",
    cpms,
    commission: avail(countryOrGroup("commission"), "commission", (v): Avail<CommissionTerms> => ({
      ok: true,
      value: { mode: v.mode, tiers: v.tiers.map((t) => ({ upTo: nullableDec(t.upTo), ratePct: dec(t.ratePct) })) },
    })),
    fixedFeeAnnual: avail(find(rows, countryCode, "fixed_fee_annual"), "fixed_fee_annual", toFee),
    retainerMonthly: avail(find(rows, countryCode, "retainer_monthly"), "retainer_monthly", toFee),
    rebate: avail(countryOrGroup("rebate_pass_back"), "rebate_pass_back", (v): Avail<RebateTerms> => ({
      ok: true,
      value: { policy: v.policy, passBackPct: nullableDec(v.passBackPct) },
    })),
  };
}

/** Fees stated only at group level (country null). */
export function buildGroupFees(rows: StoredField[]): GroupFee[] {
  return (["fixed_fee_annual", "retainer_monthly"] as const).flatMap((kind) => {
    const row = find(rows, null, kind);
    return row ? [{ kind, fee: avail(row, kind, toFee) }] : [];
  });
}
