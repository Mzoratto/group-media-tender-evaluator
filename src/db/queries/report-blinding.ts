import type { Blinder } from "@/domain/blinding";
import type { Report } from "./report";

// Blind scoring (DS3) on the dashboard, the periodic report and its XLSX export: every row that belongs to a tender
// is rewritten with that tender's blinder (getBlindersByTender). Totals and contracts carry no tender and stay as is.

export function blindReport(report: Report, blinders: Map<string, Blinder>): Report {
  if (blinders.size === 0) return report;
  const row = <T extends { tenderId: string }>(r: T): T => blinders.get(r.tenderId)?.deep(r) ?? r;
  return {
    ...report,
    baseline: report.baseline.map(row),
    negotiation: report.negotiation.map(row),
    inProgress: report.inProgress.map(row),
  };
}
