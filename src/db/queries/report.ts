import { type DeadlineBucket } from "@/domain/calc";
import type { Saving } from "@/domain/negotiation";
import {
  activeContracts,
  baselineSaving,
  inPeriod,
  noticeWindowCounts,
  spendByCategory,
  spendByCountry,
  spendTotal,
  type BaselineSaving,
  type Period,
  type ReportContract,
  type SpendRow,
  type TenderForReport,
} from "@/domain/report";
import { todayInPrague } from "@/lib/today";
import { listContracts } from "./contracts";
import { getMemo, getTenderStatusLabel } from "./memo";
import { getNegotiation } from "./negotiation";
import { getTenderCountries, getTenderHeader, listTenders } from "./tenders";

// The dashboard (as of today) and the periodic report (a period) read the same data here (slice 11). Sample
// tenders, the e-auction sample included (D22), are dropped before anything is counted.

export type ReportScope = { period: Period | null; country: string | null; today: string };

export type BaselineRow = {
  tenderId: string;
  reference: string;
  title: string;
  baselineLabel: string | null;
  approval: TenderForReport["approval"];
  saving: BaselineSaving;
};

export type NegotiationRow = {
  tenderId: string;
  reference: string;
  offerId: string;
  agencyName: string;
  /** The latest confirmed revised figure of this offer (Prague date). */
  lastConfirmedOn: string;
  saving: Saving;
};

export type ProgressRow = { tenderId: string; reference: string; title: string; statusLabel: string; countries: string[] };

export type Report = {
  scope: ReportScope;
  /** The contracts counted: active today, or at any point in the period. */
  contracts: ReportContract[];
  spendByCountry: SpendRow[];
  spendByCategory: SpendRow[];
  spendTotal: { count: number; eur: SpendRow["eur"] };
  baseline: BaselineRow[];
  /** Tenders without a counted saving in this scope (no approved award, or approved outside the period). */
  baselineNotCounted: number;
  negotiation: NegotiationRow[];
  inProgress: ProgressRow[];
  /** As of `today`, whatever the period: past windows are not stored. */
  windows: Record<DeadlineBucket, number>;
};

export async function getReport(scope: ReportScope): Promise<Report> {
  const { period, country, today } = scope;
  const [allContracts, tenderList] = await Promise.all([listContracts(), listTenders()]);
  const live = tenderList.filter((t) => !t.isSample);

  const contractRows: ReportContract[] = allContracts
    .filter((c) => !country || c.countryCode === country)
    .map((c) => ({ ...c }));
  const counted = activeContracts(contractRows, period?.from ?? today, period?.to ?? today);
  const byCountry = spendByCountry(counted);

  const tenders = await Promise.all(
    live.map(async (t) => {
      const [header, countries, memo, statusLabel] = await Promise.all([getTenderHeader(t.id), getTenderCountries(t.id), getMemo(t.id), getTenderStatusLabel(t.id, t.status)]);
      const codes = countries;
      const status = memo?.status;
      const approval =
        status && status.kind !== "not_approved"
          ? {
              current: status.kind === "approved",
              optionLabel: status.approval.optionLabel,
              totalEur: status.approval.snapshot.options.find((o) => o.id === status.approval.optionId)?.totalEur ?? null,
              approvedOn: todayInPrague(status.approval.approvedAt),
              approvedByName: status.approval.approvedByName,
            }
          : null;
      return { t, header, codes, statusLabel, approval };
    }),
  );
  const inScope = tenders.filter((x) => !country || x.codes.includes(country));

  const baselineAll = inScope.map(({ t, header, statusLabel, codes, approval }) => {
    const input: TenderForReport = {
      tenderId: t.id,
      reference: t.reference,
      title: t.title,
      statusLabel,
      countries: codes,
      baselineEur: header?.savingsBaselineEur?.toFixed(2) ?? null,
      baselineLabel: header?.savingsBaselineLabel ?? null,
      approval,
    };
    return { tenderId: t.id, reference: t.reference, title: t.title, baselineLabel: input.baselineLabel, approval, saving: baselineSaving(input) };
  });
  // In a period, a tender's saving counts in the period its award was approved.
  const baseline = period ? baselineAll.filter((b) => b.approval && inPeriod(b.approval.approvedOn, period)) : baselineAll;

  const negotiation: NegotiationRow[] = [];
  for (const { t } of inScope) {
    const offers = (await getNegotiation(t.id, country)) ?? [];
    for (const o of offers) {
      if (country && !o.countries.includes(country)) continue;
      // In a country view only that country's revised figures (or group-level ones) make an offer count there.
      const confirmedOn = o.revisions
        .filter((r) => r.status === "confirmed" && r.decidedAt && (!country || r.countryCode === null || r.countryCode === country))
        .map((r) => todayInPrague(r.decidedAt as Date));
      if (confirmedOn.length === 0 || !confirmedOn.some((d) => inPeriod(d, period))) continue;
      negotiation.push({ tenderId: t.id, reference: t.reference, offerId: o.offerId, agencyName: o.agencyName, lastConfirmedOn: confirmedOn.sort().at(-1) as string, saving: o.figures.saving });
    }
  }

  const inProgress = inScope
    .filter((x) => !(x.approval?.current ?? false))
    .map(({ t, codes, statusLabel }) => ({ tenderId: t.id, reference: t.reference, title: t.title, statusLabel, countries: codes }));

  return {
    scope,
    contracts: counted,
    spendByCountry: byCountry,
    spendByCategory: spendByCategory(counted),
    spendTotal: spendTotal(byCountry),
    baseline,
    baselineNotCounted: baselineAll.length - baseline.filter((b) => b.saving.ok).length,
    negotiation,
    inProgress,
    windows: noticeWindowCounts(contractRows, today),
  };
}
