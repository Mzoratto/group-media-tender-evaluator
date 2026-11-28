import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getReport } from "@/db/queries/report";
import { resolveDatabaseUrls } from "@/db/target";
import { quarterOf } from "@/domain/report";
import { DEMO_LABEL, reportMeta, reportPeriod, reportSheets } from "@/domain/report-sheets";
import { todayInPrague } from "@/lib/today";
import { NUMBER_FORMATS, writeWorkbook } from "@/lib/xlsx";
import { SEED_USERS } from "../../seed/data/users";
import { resetDemo } from "../../seed/reset";

// The periodic report's XLSX (slice 11) for the seeded test branch, written and read back with exceljs.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const petra = SEED_USERS.find((u) => u.key === "petra");

beforeAll(() => resetDemo(urls.direct));
afterAll(() => resetDemo(urls.direct));

const text = (v: ExcelJS.CellValue): string => (v === null || v === undefined ? "" : String(v));

async function buildWorkbook() {
  if (!petra) throw new Error("seed user petra missing");
  const today = todayInPrague();
  const parsed = reportPeriod({ period: quarterOf(today) }, today);
  if (!parsed.ok) throw new Error(parsed.error);
  const report = await getReport({ period: parsed.value, country: null, today });
  const meta = reportMeta({ period: parsed.value, now: new Date(), user: petra, country: null });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await writeWorkbook(reportSheets(report, meta))) as unknown as ArrayBuffer);
  return { report, meta, wb };
}

describe("report XLSX", () => {
  it("has the sections as sheets, the header lines first, currencies in money headers and the exact spend total", async () => {
    const { report, meta, wb } = await buildWorkbook();
    expect(wb.worksheets.map((s) => s.name)).toEqual([
      "Summary",
      "Spend by country",
      "Spend by category",
      "Contracts",
      "Baseline savings",
      "Negotiation savings",
      "Tenders in progress",
      "Notice windows",
    ]);

    for (const sheet of wb.worksheets) {
      expect(text(sheet.getCell("A1").value)).toBe(DEMO_LABEL);
      expect(text(sheet.getCell("B2").value)).toBe(meta.period);
      expect(text(sheet.getCell("B4").value)).toBe("Petra Valentová, Group Procurement Specialist");
      expect(text(sheet.getCell("B5").value)).toBe("All countries");
      // Every cell in the money format sits under a header that names its currency; rates under "(XXX per EUR)".
      const header = sheet.getRow(9);
      sheet.eachRow((row, n) => {
        if (n <= 9) return;
        row.eachCell((cell, col) => {
          if (cell.numFmt === NUMBER_FORMATS.money) expect(text(header.getCell(col).value)).toMatch(/\((CZK|PLN|RON|EUR)\)$/);
          if (cell.numFmt === NUMBER_FORMATS.rate) expect(text(header.getCell(col).value)).toMatch(/^Rate \((CZK|PLN|RON) per EUR\)$/);
          if (typeof cell.value === "number") expect(cell.numFmt).toBeTruthy();
        });
      });
    }

    const spend = wb.getWorksheet("Spend by country");
    if (!spend) throw new Error("no Spend by country sheet");
    const headers = (spend.getRow(9).values as ExcelJS.CellValue[]).map(text);
    const eurCol = headers.indexOf("Annual value in EUR (EUR)");
    expect(eurCol).toBeGreaterThan(0);
    const total = spend.getRow(spend.rowCount);
    expect(text(total.getCell(1).value)).toBe("Total");
    expect(report.spendTotal.count).toBeGreaterThan(0);
    expect((total.getCell(eurCol).value as number).toFixed(2)).toBe(report.spendTotal.eur.toFixed(2));
    expect(total.getCell(eurCol).numFmt).toBe("#,##0.00");
  });

  it("lists the main tender and never a sample tender", async () => {
    const { wb } = await buildWorkbook();
    const cells: string[] = [];
    for (const sheet of wb.worksheets) sheet.eachRow((row) => row.eachCell((cell) => void cells.push(text(cell.value))));
    expect(cells.some((c) => /^DEMO-\d{4}-01$/.test(c))).toBe(true);
    expect(cells.filter((c) => /DEMO-\d{4}-0[02]\b/.test(c))).toEqual([]);
    const progress = wb.getWorksheet("Tenders in progress");
    expect(text(progress?.getCell("A10").value)).toMatch(/^DEMO-\d{4}-01$/);
  });
});
