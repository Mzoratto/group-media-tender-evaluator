import type { TenderSetup } from "@/db/queries/tender-setup";
import { CHANNELS, type Channel } from "@/domain/calc";
import { STANDARD_CRITERIA } from "@/domain/criteria-template";
import type { TenderFormValues } from "./tender-form";

// The tender form's starting values: a saved tender's setup, or a new tender's defaults (slice 08).

/** Decimal strings as typed: "40.00" shows as "40". */
const plain = (s: string): string => (s.includes(".") ? s.replace(/\.?0+$/, "") : s);

export function formValuesFromSetup(t: TenderSetup): TenderFormValues {
  return {
    reference: t.reference,
    title: t.title,
    type: t.type,
    category: t.category,
    contractMonths: String(t.contractMonths),
    paymentDays: String(t.requestedPaymentDays),
    noticeDays: String(t.maxNoticeDays),
    auditRights: t.auditRightsRequired,
    baselineEur: plain(t.savingsBaselineEur),
    baselineLabel: t.savingsBaselineLabel,
    criteriaFixedOn: t.criteriaFixedOn,
    countries: t.countries.map((c) => c.code),
    budget: Object.fromEntries(t.countries.map((c) => [c.code, plain(c.budget)])),
    split: Object.fromEntries(t.countries.map((c) => [c.code, Object.fromEntries(CHANNELS.map((ch) => [ch, plain(c.split[ch])])) as Record<Channel, string>])),
    fx: Object.fromEntries(t.fx.map((r) => [r.currency, { rate: plain(r.ratePerEur), date: r.rateDate, source: r.sourceLabel }])),
    criteria: t.criteria.map((c) => ({ key: c.id ?? c.name, id: c.id ?? "", name: c.name, description: c.description, kind: c.kind, method: c.method, weight: String(c.weight) })),
  };
}

export function newTenderValues(defaults: { reference: string; fx: Partial<Record<string, { rate: string; date: string; source: string }>> }, today: string): TenderFormValues {
  return {
    reference: defaults.reference,
    title: "",
    type: "rfp",
    category: "media_buying",
    contractMonths: "24",
    paymentDays: "60",
    noticeDays: "90",
    auditRights: true,
    baselineEur: "",
    baselineLabel: "",
    criteriaFixedOn: today,
    countries: [],
    budget: {},
    split: {},
    fx: Object.fromEntries(Object.entries(defaults.fx).flatMap(([cur, r]) => (r ? [[cur, { ...r, rate: plain(r.rate) }]] : []))),
    criteria: STANDARD_CRITERIA.map((c) => ({ key: c.key, id: "", name: c.name, description: c.description, kind: c.kind, method: c.method, weight: String(c.weight) })),
  };
}
