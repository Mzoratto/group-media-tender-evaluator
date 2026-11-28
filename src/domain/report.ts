import Decimal from "decimal.js";
import { addDays, addMonths, deadlineBucket, DEADLINE_BUCKETS, dec, sum, ZERO, type Currency, type DeadlineBucket } from "@/domain/calc";
import { contractEur, contractTimeline } from "@/domain/contracts";
import { countryName, countryOrder } from "@/domain/countries";
import { isCalendarDate } from "@/domain/edit-rules";
import { CATEGORY_LABELS } from "@/domain/labels";

// Reporting (slice 11), pure: the dashboard and the periodic report are the same aggregations, for "today" or for a
// period. Owner's rules (D63): spend is the annual value of contracts active in the period (no splitting by days:
// nothing is estimated); a tender's saving exists only for the option an approver approved; negotiation savings are
// per offer and never summed across competing agencies, nor added to baseline savings. Sample tenders never reach
// these functions (the query layer drops them).

export type Period = { from: string; to: string; label: string };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-11" (month), "2026-Q4" (quarter) or explicit from/to calendar dates. */
export function parsePeriod(input: { period?: string; from?: string; to?: string }): { ok: true; value: Period } | { ok: false; error: string } {
  const p = input.period?.trim();
  if (p) {
    const month = /^(\d{4})-(\d{2})$/.exec(p);
    if (month && Number(month[2]) >= 1 && Number(month[2]) <= 12) {
      const from = `${month[1]}-${month[2]}-01`;
      return { ok: true, value: { from, to: addDays(addMonths(from, 1), -1), label: `${MONTHS[Number(month[2]) - 1]} ${month[1]}` } };
    }
    const quarter = /^(\d{4})-Q([1-4])$/.exec(p);
    if (quarter) {
      const from = `${quarter[1]}-${String((Number(quarter[2]) - 1) * 3 + 1).padStart(2, "0")}-01`;
      return { ok: true, value: { from, to: addDays(addMonths(from, 3), -1), label: `Q${quarter[2]} ${quarter[1]}` } };
    }
    return { ok: false, error: "Choose a month (YYYY-MM) or a quarter (YYYY-Qn)." };
  }
  const from = input.from ?? "";
  const to = input.to ?? "";
  if (!isCalendarDate(from) || !isCalendarDate(to)) return { ok: false, error: "Enter both dates of the period." };
  if (to < from) return { ok: false, error: "The period ends before it starts." };
  return { ok: true, value: { from, to, label: `${from} to ${to}` } };
}

/** The quarter that contains `date`, as a "YYYY-Qn" period string. */
export function quarterOf(date: string): string {
  return `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;
}

export type ReportContract = {
  id: string;
  supplier: string;
  countryCode: string;
  category: string;
  annualValue: string;
  currency: Currency;
  fxRatePerEur: string;
  fxDate: string;
  startDate: string;
  endDate: string;
  noticeDays: number;
  autoRenewal: boolean;
  renewalTermMonths: number | null;
  archived: boolean;
};

/** Not archived and running at any point between `from` and `to` (both inclusive). */
export function activeContracts(contracts: ReportContract[], from: string, to: string): ReportContract[] {
  return contracts.filter((c) => !c.archived && c.startDate <= to && c.endDate >= from);
}

export type LocalAmount = { currency: Currency; amount: Decimal };
export type SpendRow = { key: string; label: string; count: number; eur: Decimal; local: LocalAmount[]; contractIds: string[] };

function addLocal(list: LocalAmount[], currency: Currency, amount: Decimal): LocalAmount[] {
  const i = list.findIndex((l) => l.currency === currency);
  if (i === -1) return [...list, { currency, amount }];
  return list.map((l, j) => (j === i ? { currency, amount: l.amount.plus(amount) } : l));
}

function spendBy(contracts: ReportContract[], keyOf: (c: ReportContract) => string, labelOf: (k: string) => string): SpendRow[] {
  const rows = new Map<string, SpendRow>();
  for (const c of contracts) {
    const key = keyOf(c);
    const row = rows.get(key) ?? { key, label: labelOf(key), count: 0, eur: ZERO, local: [], contractIds: [] };
    // Each contract at the rate stored with it (slice 10); never a live rate.
    const eur = contractEur(c.annualValue, c.currency, c.fxRatePerEur, c.fxDate).eur;
    rows.set(key, { ...row, count: row.count + 1, eur: row.eur.plus(eur), local: addLocal(row.local, c.currency, dec(c.annualValue)), contractIds: [...row.contractIds, c.id] });
  }
  return [...rows.values()];
}

/** Annual contracted value per country, in the country's own currency and in EUR, in the plan's country order. */
export function spendByCountry(contracts: ReportContract[]): SpendRow[] {
  return spendBy(contracts, (c) => c.countryCode, countryName).sort((a, b) => countryOrder(a.key) - countryOrder(b.key));
}

/** Annual contracted value per category, in EUR (largest first) with each local currency beside it. */
export function spendByCategory(contracts: ReportContract[]): SpendRow[] {
  return spendBy(contracts, (c) => c.category, (k) => CATEGORY_LABELS[k] ?? k).sort((a, b) => b.eur.comparedTo(a.eur) || a.label.localeCompare(b.label));
}

export function spendTotal(rows: SpendRow[]): { count: number; eur: Decimal } {
  return { count: rows.reduce((n, r) => n + r.count, 0), eur: sum(rows.map((r) => r.eur)) };
}

export type ApprovalForReport = {
  current: boolean;
  optionLabel: string;
  /** The approved option's expected-scenario total in the memo the approver approved; null when incomplete. */
  totalEur: string | null;
  approvedOn: string;
  approvedByName: string;
};

export type TenderForReport = {
  tenderId: string;
  reference: string;
  title: string;
  statusLabel: string;
  countries: string[];
  baselineEur: string | null;
  baselineLabel: string | null;
  approval: ApprovalForReport | null;
};

export type BaselineSaving =
  | { ok: true; baselineEur: Decimal; approvedEur: Decimal; savingEur: Decimal; savingPct: Decimal; formula: string }
  | { ok: false; reason: string };

/** Baseline − the approved option's total, and its share of the baseline. Only an approved, current award counts. */
export function baselineSaving(t: TenderForReport): BaselineSaving {
  if (!t.baselineEur) return { ok: false, reason: "Insufficient data: no savings baseline set for this tender." };
  if (!t.approval) return { ok: false, reason: "Insufficient data: no approved award yet." };
  if (!t.approval.current) return { ok: false, reason: "Insufficient data: the memo changed after its approval; the approval is out of date." };
  if (!t.approval.totalEur) return { ok: false, reason: "Insufficient data: the approved option's total is incomplete." };
  const baseline = dec(t.baselineEur);
  const approved = dec(t.approval.totalEur);
  const saving = baseline.minus(approved);
  const pct = baseline.isZero() ? ZERO : saving.dividedBy(baseline).times(100);
  return {
    ok: true,
    baselineEur: baseline,
    approvedEur: approved,
    savingEur: saving,
    savingPct: pct,
    formula: `baseline ${baseline.toFixed(2)} EUR − approved ${approved.toFixed(2)} EUR = ${saving.toFixed(2)} EUR`,
  };
}

/** Counts per notice-deadline window of the contracts not archived, as on the tracker (slice 10). */
export function noticeWindowCounts(contracts: ReportContract[], today: string): Record<DeadlineBucket, number> {
  const counts = Object.fromEntries(DEADLINE_BUCKETS.map((b) => [b, 0])) as Record<DeadlineBucket, number>;
  for (const c of contracts.filter((x) => !x.archived)) counts[deadlineBucket(contractTimeline(c, today).deadline, today)] += 1;
  return counts;
}

/** True when `at` (a Prague calendar date) is within the period; a null period means "everything to date". */
export function inPeriod(at: string, period: Period | null): boolean {
  return period === null || (at >= period.from && at <= period.to);
}
