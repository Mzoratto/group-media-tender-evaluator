import { dec } from "./money";
import type { Avail, Channel, CountryPlan, FxRate, OfferCountryTerms } from "./types";

// Test-only builders. Not imported by production code.

export const ok = <T>(value: T): Avail<T> => ({ ok: true, value });
export const notStated = { ok: false, reason: "not_stated" } as const;
export const pending = { ok: false, reason: "pending_review" } as const;

export function czPlan(overrides: Partial<CountryPlan> = {}): CountryPlan {
  return {
    countryCode: "CZ",
    currency: "CZK",
    budget: dec("10000000"),
    splitPct: {
      tv: dec("50"),
      online_video: dec("30"),
      display: dec("20"),
      paid_social: dec("0"),
      ooh: dec("0"),
    },
    refCpm: { tv: dec("200"), online_video: dec("250"), display: dec("100"), paid_social: null, ooh: null },
    ...overrides,
  };
}

export const czkRate: FxRate = { currency: "CZK", ratePerEur: dec("25"), date: "2026-11-26", source: "Fictional demo rate" };

export function cpms(values: Partial<Record<Channel, string>>): OfferCountryTerms["cpms"] {
  const out = {} as OfferCountryTerms["cpms"];
  for (const ch of ["tv", "online_video", "display", "paid_social", "ooh"] as const) {
    const v = values[ch];
    out[ch] = v === undefined ? notStated : ok(dec(v));
  }
  return out;
}

export function terms(overrides: Partial<OfferCountryTerms>): OfferCountryTerms {
  return {
    pricingModel: notStated,
    feeScope: "per_country",
    cpms: cpms({}),
    commission: notStated,
    fixedFeeAnnual: notStated,
    retainerMonthly: notStated,
    rebate: notStated,
    ...overrides,
  };
}

/** Worked example agency A: 5% commission, 1% rebate passed back. */
export const agencyA = terms({
  pricingModel: ok("commission"),
  cpms: cpms({ tv: "180", online_video: "260", display: "90" }),
  commission: ok({ mode: "single", tiers: [{ upTo: null, ratePct: dec("5") }] }),
  rebate: ok({ policy: "passed_back", passBackPct: dec("1") }),
});

/** Worked example agency B: retainer 60,000 CZK a month, rebates retained. */
export const agencyB = terms({
  pricingModel: ok("retainer"),
  cpms: cpms({ tv: "170", online_video: "240", display: "95" }),
  retainerMonthly: ok({ amount: dec("60000"), currency: "CZK", tiers: null }),
  rebate: ok({ policy: "retained", passBackPct: null }),
});
