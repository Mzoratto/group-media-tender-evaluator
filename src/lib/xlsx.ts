import ExcelJS from "exceljs";

// Spreadsheet export (slice 11): plain values, never formulas, so every figure in the file can be checked by hand.
// Numbers arrive as decimal strings (already rounded by the domain's formatter) and are written as number cells.

export type NumberFormat = "money" | "rate" | "pct" | "int";

/** Text, a number given as a decimal string with its display format, or an empty cell. */
export type XlsxCell = string | { number: string; format: NumberFormat } | null;

export type XlsxRow = { cells: XlsxCell[]; bold?: boolean };

export type XlsxSheet = { name: string; widths: number[]; rows: XlsxRow[] };

/** Excel number formats: money with 2 decimals, rates as stored (2 to 6 decimals), percent units (4.5 means 4.5%). */
export const NUMBER_FORMATS: Record<NumberFormat, string> = {
  money: "#,##0.00",
  rate: "0.00####",
  pct: '0.00"%"',
  int: "0",
};

export async function writeWorkbook(sheets: XlsxSheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Tender Evaluator (demo with fictional data)";
  for (const s of sheets) {
    const sheet = wb.addWorksheet(s.name);
    s.widths.forEach((w, i) => {
      sheet.getColumn(i + 1).width = w;
    });
    s.rows.forEach((r, i) => {
      const row = sheet.getRow(i + 1);
      r.cells.forEach((c, j) => {
        if (c === null) return;
        const cell = row.getCell(j + 1);
        if (typeof c === "string") {
          cell.value = c;
        } else {
          cell.value = Number(c.number);
          cell.numFmt = NUMBER_FORMATS[c.format];
        }
      });
      if (r.bold) row.font = { bold: true };
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
