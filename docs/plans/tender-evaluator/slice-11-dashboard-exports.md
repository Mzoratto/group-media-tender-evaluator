# Slice 11: Dashboard, periodic report and exports

## Scope and user flow

`/` becomes the dashboard (it redirected to `/tenders` until now):
- Spend by country and by category (EUR): contracted annual value from the contract tracker, plus the proposed scenario of approved tenders labelled separately.
- Savings per tender against the tender's named baseline (D17): baseline label, baseline EUR, proposed scenario total EUR, saving EUR and %; "not yet proposed" when no scenario is proposed.
- Tenders in progress with status and next step (missing confirmations, pending suggestions, open Legal reviews, awaiting approval).
- Contracts with notice deadlines within 90 and 180 days (from slice 10).

`/reports?period=2026-Q4` (quarter or month): the same figures for a period, printable via the print stylesheet (PDF through the browser). Export buttons:
- `GET /api/export/report.xlsx?period=…`: sheets Spend by country, Spend by category, Savings, Tenders, Contracts expiring; currency in every header; numeric cells typed as numbers with 2-decimal format (values from Decimal strings).
- `GET /api/export/tender/[id].xlsx`: offers, per-country costs (all scenarios with formulas as text), scenarios, scores, flags, audit log for the tender.
- Memo PDF stays the slice 06 print stylesheet.
- **Contract tracker country filter** (owner, after PR #19; left out of slice 10 by agreement): `/contracts` gets a country filter kept in the URL, defaulting to the acting user's home country when they have one and to all countries otherwise; the window tab counts and the sidebar count follow the filter. This slice groups contracts by country anyway.

## Dependencies

Slice 06 (proposed scenario and approval), slice 10 (contracts).

## Files

Create:
- `src/domain/calc/savings.ts` + tests (`tenderSavings(baselineEur, proposedEur)`).
- `src/domain/report.ts`: `buildReport(inputs, period): Report` (pure) + tests.
- `src/db/queries/report.ts`.
- `src/app/page.tsx` (dashboard), `src/app/reports/page.tsx`.
- `src/app/api/export/report.xlsx/route.ts`, `src/app/api/export/tender/[id]/route.ts`.
- `src/lib/xlsx.ts`: `writeWorkbook(sheets: Sheet[]): Promise<Buffer>` using exceljs.

## Validation rules

- Sample tenders (D22) are excluded from every dashboard block, the periodic report, savings figures and the report XLSX, in the query layer (`where tenders.is_sample = false`). The per-tender XLSX export of a sample tender is allowed and its first row says "Sample tender: not counted in reports". Integration test: totals with and without the sample tender's data are identical; the sample tender never appears in "Tenders in progress".
- Period parameter `YYYY-Qn` or `YYYY-MM`; invalid → 400 with message.
- Export routes are GET, read-only, `Content-Disposition: attachment`, filename includes "demo-fictional-data".
- Every sheet's first row: "Demo with fictional data".

## UI states

- Dashboard cards with empty states ("No approved tenders yet", "No contracts expiring in 180 days").
- Report: period picker; print layout; export buttons with download.

## Tests

Unit: savings (positive, negative "costs more than baseline", missing proposal); report aggregation by country and category with mixed currencies converted using each source's stored rate.
Integration: report for the seeded data; XLSX export parsed back with exceljs: sheet names, headers include currency codes, a known cell value equals the Decimal-derived value.
E2E: dashboard shows the four blocks; download the report XLSX (Playwright download event, file size > 0).

## Verification

```sh
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npm run dev   # walk: Dashboard → Reports → export XLSX (open in a spreadsheet) → print preview
```

## Definition of done

- Dashboard, report, XLSX exports and print-to-PDF work on seeded data.
- Tracker row 11 ticked; PR opened.

## As built

**Owner's answers (D63) and the permissions rule (D64)** replace the plan above where they differ:

1. **Spend** is the annual value of the signed contracts active today (dashboard) or at any point in the period (report), each at the rate stored with it. Contracts in the period are not split by days, and no proposed scenario is added.
2. **Savings against the baseline** count only the option an approver approved in the memo, at the total in the approved snapshot. Otherwise the row reads "Insufficient data" with the reason: no approved award yet, the approval is out of date, no baseline, or the approved total is incomplete. A tender counts in the period its award was approved.
3. **Negotiation savings** are a new section: per offer, first offer → current (expected scenario), never totalled and never added to baseline savings. An offer counts in the period one of its revised figures was confirmed; in a country view, only for that country's revised figures or group-level ones.
4. **Tenders in progress** are the tenders without a current approved award, with the stage label from `getTenderStatusLabel`. "Next step" was dropped: the stage label already names what is pending. Notice windows are counted as of the day the report is made, whatever the period.
5. **The per-tender XLSX export** (`/api/export/tender/[id]`) was dropped: not requested.

**Files:**
- `src/domain/report.ts`: period parsing, active contracts, spend by country and category, baseline saving, notice-window counts. Pure, with tests.
- `src/db/queries/report.ts`: `getReport({ period, country, today })`, the one read behind the dashboard, the report page and the export. It drops sample tenders.
- `src/components/report-sections.tsx`: the sections, shared by `/` and `/reports`.
- `src/domain/report-sheets.ts` and `src/lib/xlsx.ts`: the workbook. It has a Summary sheet, then one sheet per section. Every sheet opens with the demo label, period, generated at, by and country filter. Money headers carry the currency, with one local-currency column per currency. Values are written, not formulas, and each contract row carries its rate, rate date and conversion.

**Charts** are plain horizontal bars (no chart library) in the design tokens. Each bar is labelled with its name and amount, and has "Show as table" beside it. In print the table is printed open.

**PDF:** the print stylesheet prints the header and every section. The spend section may break between its charts and tables; the shorter sections stay on one page. Each section repeats "Demo with fictional data", because a label in the page margin (`@page` margin boxes) did not render in Chrome's PDF.

**Country filter on `/contracts`:** `?country=`, defaulting to the acting user's home country. The window tabs, the archived list and the sidebar count follow it. `getShellCounts` returns `contractsByCountry`, and `pickContractCount` chooses the count.

**Start page:** `/` is the dashboard (it redirected to `/tenders` before). The demo path now starts there.

**Before slice 11, on the same branch:** only the procurement role confirms or corrects figures that feed the cost model (D64).
