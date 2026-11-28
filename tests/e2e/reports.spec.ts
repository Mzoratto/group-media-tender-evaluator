import ExcelJS from "exceljs";
import { expect, test } from "@playwright/test";
import { resetTestDatabase } from "../support/test-db";

// The periodic report (slice 11): its header, the print layout, the XLSX export (whose spend total matches the
// dashboard's for a period that is just today) and an invalid period.

test.beforeAll(resetTestDatabase);

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const year = today.slice(0, 4);
const quarter = Math.floor((Number(today.slice(5, 7)) - 1) / 3) + 1;
const grouped = (n: number) => n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

test("report: header lines, print layout and an invalid period", async ({ page }) => {
  await page.goto(`/reports?period=${year}-Q${quarter}`);
  const header = page.locator("header", { has: page.getByRole("heading", { level: 1, name: "Report" }) });
  await expect(header.getByText(new RegExp(`^Q${quarter} ${year}: \\d{1,2} \\w{3,4} ${year} – \\d{1,2} \\w{3,4} ${year}$`))).toBeVisible();
  await expect(header.getByText(/^\d{1,2} \w{3,4} \d{4}, \d{2}:\d{2} \(Prague\)$/)).toBeVisible();
  await expect(header.getByText("Petra Valentová, Group Procurement Specialist", { exact: true })).toBeVisible();
  await expect(header.getByText("Demo with fictional data", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Spend from signed contracts" })).toBeVisible();

  // Print (the PDF): the header and every section stay; the sidebar, the filters and the buttons go.
  await page.emulateMedia({ media: "print" });
  await expect(header.getByText("Demo with fictional data", { exact: true })).toBeVisible();
  for (const name of ["Spend from signed contracts", "Savings against each tender's baseline", "Negotiation savings against first offers", "Tenders in progress", "Contracts by notice window"]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  await expect(page.locator("#sidebar")).toBeHidden();
  await expect(page.getByRole("form", { name: "Month" })).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Country view" })).toBeHidden();
  await expect(page.getByRole("link", { name: "Export XLSX" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeHidden();
  await page.emulateMedia({ media: "screen" });

  // An invalid period shows parsePeriod's error and no report.
  await page.goto("/reports?period=2026-13");
  // Scoped to main: Next's route announcer is an (empty) alert too.
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Choose a month (YYYY-MM) or a quarter (YYYY-Qn).");
  await expect(page.getByRole("heading", { level: 2, name: "Spend from signed contracts" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Export XLSX" })).toHaveCount(0);
});

test("report: the XLSX spend total equals the dashboard's for a period that is today", async ({ page }) => {
  await page.goto("/?country=all");
  const dashboardTotal = await page
    .getByRole("region", { name: "Spend from signed contracts" })
    .getByRole("link", { name: /^-?[\d,]+\.\d{2} EUR$/ })
    .first()
    .innerText();

  await page.goto(`/reports?from=${today}&to=${today}&country=all`);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export XLSX" }).click()]);
  expect(download.suggestedFilename()).toBe(`report-${today}-${today}-demo-fictional-data.xlsx`);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(await download.path());
  const spend = wb.getWorksheet("Spend by country");
  if (!spend) throw new Error("no Spend by country sheet");
  expect(spend.getCell("A1").value).toBe("Demo with fictional data");
  const headers = (spend.getRow(9).values as ExcelJS.CellValue[]).map((v) => String(v ?? ""));
  const total = spend.getRow(spend.rowCount);
  expect(total.getCell(1).value).toBe("Total");
  const eur = total.getCell(headers.indexOf("Annual value in EUR (EUR)")).value;
  expect(typeof eur).toBe("number");
  expect(`${grouped(eur as number)} EUR`).toBe(dashboardTotal.trim());
});
