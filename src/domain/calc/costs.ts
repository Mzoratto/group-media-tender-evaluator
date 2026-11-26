import type Decimal from "decimal.js";
import { formatCount, formatMoney, formatPct } from "./format";
import { toEur } from "./fx";
import { Dec, dec, sum, ZERO } from "./money";
import {
  CHANNELS,
  type Avail,
  type CommissionTerms,
  type CostNote,
  type CountryCost,
  type CountryPlan,
  type FeeTerms,
  type FxRate,
  type GroupCost,
  type Line,
  type Missing,
  type OfferCountryTerms,
  type ReferencePlanRow,
} from "./types";

export const CHANNEL_LABELS = {
  tv: "TV",
  online_video: "Online video",
  display: "Display",
  paid_social: "Paid social",
  ooh: "Out-of-home",
} as const;

const HUNDRED = dec("100");
const THOUSAND = dec("1000");
const TWELVE = dec("12");

/** Scenario adjustment in percent (−20, 0, +20) → multiplier on reference impressions. */
export function scenarioFactor(adjustPct: Decimal): Decimal {
  return dec("1").plus(adjustPct.dividedBy(HUNDRED));
}

/** reference impressions = budget × split / reference CPM × 1000, scaled by the scenario factor. */
export function referenceImpressions(budget: Decimal, splitPct: Decimal, refCpm: Decimal, factor: Decimal): Decimal {
  return budget.times(splitPct).dividedBy(HUNDRED).dividedBy(refCpm).times(THOUSAND).times(factor);
}

export function referencePlan(plan: CountryPlan, factor: Decimal): ReferencePlanRow[] {
  return CHANNELS.map((channel) => {
    const splitPct = plan.splitPct[channel];
    const budgetShare = plan.budget.times(splitPct).dividedBy(HUNDRED);
    const refCpm = plan.refCpm[channel];
    if (splitPct.isZero()) {
      return { channel, splitPct, budgetShare, refCpm, impressions: ZERO, formula: "0% of budget" };
    }
    if (refCpm === null) {
      return { channel, splitPct, budgetShare, refCpm, impressions: null, formula: "No reference CPM" };
    }
    const impressions = referenceImpressions(plan.budget, splitPct, refCpm, factor);
    const scale = factor.equals(1) ? "" : ` × ${factor.toString()}`;
    return {
      channel,
      splitPct,
      budgetShare,
      refCpm,
      impressions,
      formula: `${formatMoney(plan.budget, plan.currency)} × ${formatPct(splitPct)} / ${formatMoney(refCpm, plan.currency)} × 1000${scale} = ${formatCount(impressions)}`,
    };
  });
}

function sortedTiers(terms: CommissionTerms): CommissionTerms["tiers"] {
  return [...terms.tiers].sort((a, b) => {
    if (a.upTo === null) return 1;
    if (b.upTo === null) return -1;
    return a.upTo.comparedTo(b.upTo);
  });
}

/** Commission on media cost. Null when tiers are given but their mode is not stated (D7). */
export function commissionAmount(media: Decimal, terms: CommissionTerms): Decimal | null {
  const tiers = sortedTiers(terms);
  switch (terms.mode) {
    case "not_stated":
      return null;
    case "single":
      return media.times(tiers[0].ratePct).dividedBy(HUNDRED);
    case "whole_volume": {
      const tier = tiers.find((t) => t.upTo === null || media.lessThanOrEqualTo(t.upTo)) ?? tiers[tiers.length - 1];
      return media.times(tier.ratePct).dividedBy(HUNDRED);
    }
    case "marginal": {
      let total = ZERO;
      let floor = ZERO;
      for (const tier of tiers) {
        const top = tier.upTo === null ? media : Dec.min(media, tier.upTo);
        if (top.greaterThan(floor)) total = total.plus(top.minus(floor).times(tier.ratePct).dividedBy(HUNDRED));
        if (tier.upTo === null || media.lessThanOrEqualTo(tier.upTo)) break;
        floor = tier.upTo;
      }
      return total;
    }
  }
}

/** Fee for the year (or month, for retainers). Fee tiers apply only when the offer states them. */
export function feeAmount(fee: FeeTerms, media: Decimal): Decimal {
  if (!fee.tiers || fee.tiers.length === 0) return fee.amount;
  const tier = fee.tiers.find((t) => t.upToMedia === null || media.lessThanOrEqualTo(t.upToMedia));
  return (tier ?? fee.tiers[fee.tiers.length - 1]).amount;
}

function commissionFormula(media: Decimal, terms: CommissionTerms, currency: string): string {
  const tiers = sortedTiers(terms);
  if (terms.mode === "single") return `${formatPct(tiers[0].ratePct)} × ${formatMoney(media, currency)} media cost`;
  if (terms.mode === "whole_volume") {
    const tier = tiers.find((t) => t.upTo === null || media.lessThanOrEqualTo(t.upTo)) ?? tiers[tiers.length - 1];
    return `${formatPct(tier.ratePct)} × ${formatMoney(media, currency)} media cost (whole-volume tier)`;
  }
  const parts: string[] = [];
  let floor = ZERO;
  for (const tier of tiers) {
    const top = tier.upTo === null ? media : Dec.min(media, tier.upTo);
    if (top.greaterThan(floor)) parts.push(`${formatPct(tier.ratePct)} × ${formatMoney(top.minus(floor), currency)}`);
    if (tier.upTo === null || media.lessThanOrEqualTo(tier.upTo)) break;
    floor = tier.upTo;
  }
  return `${parts.join(" + ")} (marginal bands)`;
}

/** Cost of one offer in one country on the reference plan, scaled by the scenario factor. */
export function countryCost(plan: CountryPlan, terms: OfferCountryTerms, factor: Decimal, fx: FxRate): CountryCost {
  const missing: Missing[] = [];
  const lines: Line[] = [];
  const notes: CostNote[] = [];
  const currency = plan.currency;
  const need = <T>(field: string, value: Avail<T>): T | null => {
    if (value.ok) return value.value;
    missing.push({ field, reason: value.reason });
    return null;
  };

  // Media cost on the reference plan.
  const mediaParts: Decimal[] = [];
  for (const channel of CHANNELS) {
    const splitPct = plan.splitPct[channel];
    if (splitPct.isZero()) continue;
    const refCpm = plan.refCpm[channel];
    if (refCpm === null) missing.push({ field: `reference_cpm.${channel}`, reason: "reference_cpm_missing" });
    const cpm = need(`cpm.${channel}`, terms.cpms[channel]);
    if (refCpm === null || cpm === null) continue;
    const impressions = referenceImpressions(plan.budget, splitPct, refCpm, factor);
    const amount = impressions.times(cpm).dividedBy(THOUSAND);
    mediaParts.push(amount);
    lines.push({
      key: `media.${channel}`,
      label: `${CHANNEL_LABELS[channel]} media`,
      amount,
      currency,
      formula: `${formatCount(impressions)} impressions × ${formatMoney(cpm, currency)} CPM / 1000`,
    });
  }
  const mediaCost = sum(mediaParts);

  // Remuneration.
  const remunerationParts: Decimal[] = [];
  let remunerationAtGroupLevel = false;
  const model = need("pricing_model", terms.pricingModel);

  const addCommission = (required: boolean): void => {
    const c = terms.commission;
    if (!c.ok) {
      if (required || c.reason !== "not_stated") missing.push({ field: "commission", reason: c.reason });
      return;
    }
    const amount = commissionAmount(mediaCost, c.value);
    if (amount === null) {
      missing.push({ field: "commission", reason: "tier_mode_not_stated" });
      return;
    }
    remunerationParts.push(amount);
    lines.push({ key: "commission", label: "Commission", amount, currency, formula: commissionFormula(mediaCost, c.value, currency) });
  };

  const addFee = (kind: "fixed_fee_annual" | "retainer_monthly", required: boolean): void => {
    if (terms.feeScope === "group") {
      remunerationAtGroupLevel = true;
      return;
    }
    const f = kind === "fixed_fee_annual" ? terms.fixedFeeAnnual : terms.retainerMonthly;
    if (!f.ok) {
      if (required || f.reason !== "not_stated") missing.push({ field: kind, reason: f.reason });
      return;
    }
    if (f.value.currency !== currency) {
      missing.push({ field: kind, reason: "currency_mismatch" });
      return;
    }
    const base = feeAmount(f.value, mediaCost);
    const amount = kind === "retainer_monthly" ? base.times(TWELVE) : base;
    remunerationParts.push(amount);
    lines.push({
      key: kind,
      label: kind === "retainer_monthly" ? "Retainer" : "Fixed fee",
      amount,
      currency,
      formula: kind === "retainer_monthly" ? `${formatMoney(base, currency)} per month × 12` : `${formatMoney(base, currency)} per year`,
    });
  };

  if (model === "commission") addCommission(true);
  if (model === "fixed_fee") addFee("fixed_fee_annual", true);
  if (model === "retainer") addFee("retainer_monthly", true);
  if (model === "mixed") {
    const before = missing.length;
    addCommission(false);
    addFee("fixed_fee_annual", false);
    addFee("retainer_monthly", false);
    if (remunerationParts.length === 0 && !remunerationAtGroupLevel && missing.length === before) {
      missing.push({ field: "remuneration", reason: "not_stated" });
    }
  }
  if (remunerationAtGroupLevel) {
    notes.push({ kind: "group_level_fee", text: "Fee quoted at group level only: not in this country's total, added once to the group total." });
  }

  // Rebates: only amounts contractually passed back are subtracted.
  let rebatePassedBack = ZERO;
  const r = terms.rebate;
  if (!r.ok) {
    if (r.reason === "not_stated") notes.push({ kind: "rebate_not_stated", text: "Rebate policy not stated: nothing subtracted." });
    else missing.push({ field: "rebate_pass_back", reason: r.reason });
  } else if (r.value.policy === "passed_back" && r.value.passBackPct !== null) {
    rebatePassedBack = mediaCost.times(r.value.passBackPct).dividedBy(HUNDRED);
    lines.push({
      key: "rebate",
      label: "Rebate passed back",
      amount: rebatePassedBack.negated(),
      currency,
      formula: `-${formatPct(r.value.passBackPct)} × ${formatMoney(mediaCost, currency)} media cost`,
    });
  } else if (r.value.policy === "passed_back") {
    notes.push({ kind: "rebate_not_quantified", text: "Rebates passed back, but the amount is not quantified: nothing subtracted." });
  } else if (r.value.policy === "retained") {
    notes.push({ kind: "rebate_retained", text: "Volume rebates are retained by the agency, so nothing is subtracted (flagged)." });
  } else if (r.value.policy === "undisclosed") {
    notes.push({ kind: "rebate_undisclosed", text: "Rebate handling undisclosed: nothing subtracted (flagged)." });
  }

  if (missing.length > 0) {
    return { status: "incomplete", countryCode: plan.countryCode, currency, lines, notes, missing };
  }

  const remuneration = remunerationParts.length > 0 ? sum(remunerationParts) : null;
  const totalLocal = mediaCost.plus(remuneration ?? ZERO).minus(rebatePassedBack);
  const eur = toEur(totalLocal, fx);
  return {
    status: "complete",
    countryCode: plan.countryCode,
    currency,
    lines,
    notes,
    mediaCost,
    remuneration,
    remunerationAtGroupLevel,
    rebatePassedBack,
    totalLocal,
    totalEur: eur.eur,
    eurFormula: eur.formula,
    fx,
  };
}

/** Group total in EUR. groupLines (EUR) hold fees quoted at group level, added once. */
export function groupCost(countries: CountryCost[], groupLines: Line[]): GroupCost {
  for (const line of groupLines) {
    if (line.currency !== "EUR") throw new Error(`group-level line ${line.key} must be in EUR`);
  }
  const complete = countries.filter((c) => c.status === "complete");
  const partialEur = sum(complete.map((c) => c.totalEur)).plus(sum(groupLines.map((l) => l.amount)));
  const allComplete = complete.length === countries.length;
  return {
    status: allComplete ? "complete" : "incomplete",
    totalEur: allComplete ? partialEur : null,
    partialEur,
    completeCount: complete.length,
    countryCount: countries.length,
    groupLines,
  };
}
