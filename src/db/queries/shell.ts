import { and, eq, sql } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { getBenchmarkRecords } from "@/db/queries/benchmarks";
import { listTenders } from "@/db/queries/tenders";
import { agencies, auditLog, checklistItems, contracts, offers, tenders } from "@/db/schema";

/** `contracts` is the total of active contracts; `contractsByCountry` splits it by country (absent = 0). */
export type ShellCounts = {
  tenders: number;
  agencies: number;
  contracts: number;
  contractsByCountry: Record<string, number>;
  benchmarks: number;
  audit: number;
  checklists: number;
};

/** The sidebar's count badges (D48). Sample tenders and their agencies are not counted (D22). Cached per request. */
export const getShellCounts = cache(async (): Promise<ShellCounts> => {
  const [tenderRows, [agencyRow], contractRows, benchmarks, [auditRow], [checklistRow]] = await Promise.all([
    listTenders(),
    db
      .select({ n: sql<number>`count(distinct ${agencies.id})::int` })
      .from(agencies)
      .innerJoin(offers, eq(offers.agencyId, agencies.id))
      .innerJoin(tenders, eq(tenders.id, offers.tenderId))
      .where(eq(tenders.isSample, false)),
    db
      .select({ country: contracts.countryCode, n: sql<number>`count(*)::int` })
      .from(contracts)
      .where(eq(contracts.archived, false))
      .groupBy(contracts.countryCode),
    getBenchmarkRecords(),
    db.select({ n: sql<number>`count(*)::int` }).from(auditLog),
    db.select({ n: sql<number>`count(*)::int` }).from(checklistItems).where(and(eq(checklistItems.archived, false))),
  ]);
  return {
    tenders: tenderRows.filter((t) => !t.isSample).length,
    agencies: agencyRow?.n ?? 0,
    contracts: contractRows.reduce((sum, r) => sum + r.n, 0),
    contractsByCountry: Object.fromEntries(contractRows.map((r) => [r.country, r.n])),
    benchmarks: benchmarks.length,
    audit: auditRow?.n ?? 0,
    checklists: checklistRow?.n ?? 0,
  };
});

/** The tender `/tenders` opens (D48): the first non-sample tender, else the first tender, else none. */
export async function getStartTenderId(): Promise<string | null> {
  const rows = await listTenders();
  return (rows.find((t) => !t.isSample) ?? rows[0])?.id ?? null;
}
