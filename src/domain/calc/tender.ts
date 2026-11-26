import type Decimal from "decimal.js";
import { countryCost, feeAmount, groupCost } from "./costs";
import { formatMoney } from "./format";
import { toEur } from "./fx";
import { sum, ZERO } from "./money";
import type {
  Avail,
  CountryCost,
  CountryPlan,
  Currency,
  FeeTerms,
  FxRate,
  GroupCost,
  Line,
  Missing,
  OfferCountryTerms,
} from "./types";

export type GroupFee = { kind: "fixed_fee_annual" | "retainer_monthly"; fee: Avail<FeeTerms> };

export type OfferCostInput = {
  countries: string[];
  termsByCountry: Record<string, OfferCountryTerms>;
  /** Fees the offer states only at group level. */
  groupFees: GroupFee[];
};

export type OfferCosts = {
  byCountry: Record<string, CountryCost>;
  group: GroupCost;
  groupMissing: Missing[];
  /** A fee quoted only at group level cannot be split per country: the offer stays out of the per-country mix. */
  excludedFromMix: boolean;
};

export type FxTable = Partial<Record<Currency, FxRate>>;

export function fxFor(fx: FxTable, currency: Currency): FxRate {
  const rate = fx[currency];
  if (!rate) throw new Error(`No FX rate for ${currency} in the tender's rate table`);
  return rate;
}

/** Costs of one offer across the countries it covers, with group-level fees added once. */
export function offerCosts(plans: Record<string, CountryPlan>, fx: FxTable, offer: OfferCostInput, factor: Decimal): OfferCosts {
  const byCountry: Record<string, CountryCost> = {};
  for (const code of offer.countries) {
    const plan = plans[code];
    if (!plan) throw new Error(`Offer covers ${code}, which is not in the tender's scope`);
    const terms = offer.termsByCountry[code];
    if (!terms) throw new Error(`No offer terms for ${code}`);
    byCountry[code] = countryCost(plan, terms, factor, fxFor(fx, plan.currency));
  }

  const countries = Object.values(byCountry);
  const groupMissing: Missing[] = [];
  const groupLines: Line[] = [];
  const allComplete = countries.every((c) => c.status === "complete");
  const groupMediaEur = allComplete
    ? sum(countries.map((c) => (c.status === "complete" ? toEur(c.mediaCost, c.fx).eur : ZERO)))
    : null;

  for (const { kind, fee } of offer.groupFees) {
    if (!fee.ok) {
      groupMissing.push({ field: kind, reason: fee.reason });
      continue;
    }
    const rate = fxFor(fx, fee.value.currency);
    if (fee.value.tiers && groupMediaEur === null) {
      // Fee tiers depend on group media cost, which is unknown while a country is incomplete.
      continue;
    }
    const mediaInFeeCurrency = groupMediaEur === null ? ZERO : groupMediaEur.times(rate.ratePerEur);
    const base = feeAmount(fee.value, mediaInFeeCurrency);
    const annual = kind === "retainer_monthly" ? base.times(12) : base;
    const eur = toEur(annual, rate);
    const stated =
      kind === "retainer_monthly" ? `${formatMoney(base, fee.value.currency)} per month × 12` : `${formatMoney(base, fee.value.currency)} per year`;
    groupLines.push({
      key: `group.${kind}`,
      label: kind === "retainer_monthly" ? "Group retainer" : "Group fixed fee",
      amount: eur.eur,
      currency: "EUR",
      formula: fee.value.currency === "EUR" ? stated : `${stated}; ${eur.formula}`,
    });
  }

  const group = groupCost(countries, groupLines);
  const incompleteGroup: GroupCost = { ...group, status: "incomplete", totalEur: null };
  return {
    byCountry,
    group: groupMissing.length > 0 ? incompleteGroup : group,
    groupMissing,
    excludedFromMix: offer.groupFees.length > 0 || countries.some((c) => c.status === "complete" && c.remunerationAtGroupLevel),
  };
}

export type OfferTotal = { offerId: string; countries: string[]; totalEur: Decimal | null };

/**
 * The offer with the lowest complete group total among those covering every tender country
 * (a single agency for the whole group). Local offers are compared per country instead.
 */
export function cheapestFullCoverage(offers: OfferTotal[], tenderCountries: string[]): string | null {
  const candidates = offers
    .flatMap((o) =>
      o.totalEur !== null && tenderCountries.every((c) => o.countries.includes(c)) ? [{ id: o.offerId, total: o.totalEur }] : [],
    )
    .sort((a, b) => a.total.comparedTo(b.total) || a.id.localeCompare(b.id));
  return candidates[0]?.id ?? null;
}
