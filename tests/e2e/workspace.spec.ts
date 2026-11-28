import { expect, test, type Page } from "@playwright/test";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SAMPLE_TENDER_ID } from "../../seed/data/sample-tender";
import { resetTestDatabase } from "../support/test-db";

// DS2: the evaluation workspace at /tenders/[id]. Starts from the seeded state.
test.beforeAll(resetTestDatabase);

const base = `/tenders/${MAIN_TENDER_ID}`;
const matrix = (page: Page) => page.getByRole("table", { name: "Comparison matrix" });
/** The cells of one matrix row, by its row header. */
const rowCells = (page: Page, header: RegExp) => matrix(page).getByRole("row", { name: header }).getByRole("cell");

test("the stored reference and the date the criteria were fixed, with the warning case", async ({ page }) => {
  await page.goto(base);
  const chips = page.getByRole("navigation", { name: "Tenders" });
  await expect(chips.getByRole("link", { name: /^DEMO-\d{4}-01 — / })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("header", { has: page.getByRole("heading", { level: 1 }) })).toContainText(/DEMO-\d{4}-01/);
  const summary = page.getByRole("region", { name: "Tender summary" });
  await expect(summary).toContainText("Fixed before offers were opened");
  await expect(summary).not.toContainText("Criteria changed after offers were received");

  // The planted sample: its criteria were changed after its offer arrived (D50); the memo lists it as an open point.
  await chips.getByRole("link", { name: /^DEMO-\d{4}-00 — Sample: planted test cases/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sample: planted test cases" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tender summary" })).toContainText("Criteria changed after offers were received");
  await expect(page.getByRole("region", { name: "Tender summary" })).not.toContainText("Fixed before offers were opened");
  await page.goto(`/tenders/${SAMPLE_TENDER_ID}/memo`);
  await expect(page.getByRole("article", { name: "Decision memo" })).toContainText(/Evaluation criteria were changed on \S+, after the first offer was received on \S+\./);
});

test("the cost toggle switches every column between normalised annual cost and the raw quote", async ({ page }) => {
  await page.goto(base);
  const normalised = rowCells(page, /^Normalised annual cost/);
  await expect(normalised).toHaveCount(4);
  for (const cell of await normalised.all()) await expect(cell).toContainText(/\d[\d,]*\.\d{2} EUR/);

  await page.getByRole("navigation", { name: "Cost" }).getByRole("link", { name: "Raw quote" }).click();
  await expect(page).toHaveURL(/cost=raw/);
  await expect(matrix(page).getByRole("row", { name: /^Normalised annual cost/ })).toHaveCount(0);
  const raw = rowCells(page, /^Raw quote/);
  await expect(raw).toHaveCount(4);
  for (const [i, text] of ["Commission 4.50%", "Retainer", "Fixed fee 600,000.00 PLN a year", "Fixed fee 480,000.00 RON a year"].entries()) {
    await expect(raw.nth(i)).toContainText(text);
    await expect(raw.nth(i)).not.toContainText(/\d EUR$/);
  }
  // The other controls keep the choice.
  await page.getByRole("navigation", { name: "Scenario" }).getByRole("link", { name: /High/ }).click();
  await expect(page).toHaveURL(/cost=raw/);
  await expect(page).toHaveURL(/scenario=high/);
});

test("every value in the matrix links to its quoted passage, or to its formula and rate", async ({ page }) => {
  await page.goto(base);
  // count() does not wait: the matrix must be on screen first (a cold database can take a few seconds).
  await expect(matrix(page).getByRole("row", { name: /^Weighted score/ })).toBeVisible();
  const cells = matrix(page).locator("tbody td");
  const count = await cells.count();
  expect(count).toBeGreaterThan(40);
  for (const cell of await cells.all()) {
    // The last row opens the drawer; every other cell carries a link to where its value comes from.
    if ((await cell.getByRole("button", { name: /^Inspect offer/ }).count()) > 0) continue;
    const href = await cell.getByRole("link").first().getAttribute("href");
    expect(href).toMatch(/\/offers\/[0-9a-f-]+\?show=all&field=[0-9a-f-]+|\/costs.*#cost-[0-9a-f-]+|\/scoring.*#(summary-heading|criterion-[0-9a-f-]+)|\/compliance|\/offers\/[0-9a-f-]+\?show=all/);
  }
  // A cost opens its column on the Costs page, where each country shows its formula and exchange rate.
  await rowCells(page, /^Normalised annual cost/).first().getByRole("link").first().click();
  await expect(page).toHaveURL(/\/costs#cost-/);
  await expect(page.getByRole("table", { name: "Annual cost by country" })).toContainText("CZK per EUR");
});

test("a country view shows only the offers covering that country, and nothing of another country", async ({ page }) => {
  await page.goto(`${base}?country=PL`);
  const names = matrix(page).getByRole("columnheader").getByRole("button");
  await expect(names).toHaveCount(3);
  await expect(matrix(page)).not.toContainText("Oltenvia Media");
  await expect(rowCells(page, /^Normalised annual cost/).first()).toContainText("PLN");
  // Whole-offer rows say what they belong to.
  await expect(matrix(page).getByRole("row", { name: /^Payment terms/ })).toContainText("Whole offer");
});

test("the read-only drawer closes with its button and with Escape, and gives focus back", async ({ page }) => {
  await page.goto(base);
  const opener = matrix(page).getByRole("columnheader").getByRole("button", { name: /Tessaride Collective/ });
  await opener.click();
  const drawer = page.getByRole("dialog", { name: "Tessaride Collective" });
  await expect(drawer).toBeVisible();
  await expect(drawer).toContainText("Committee scores and comments");
  await expect(drawer.getByRole("button", { name: "Close" })).toBeFocused();
  // Read only: no form, no field to type in.
  await expect(drawer.getByRole("textbox")).toHaveCount(0);
  await drawer.getByRole("button", { name: "Close" }).click();
  await expect(drawer).toBeHidden();
  await expect(opener).toBeFocused();

  const inspect = matrix(page).getByRole("button", { name: "Inspect offer: Wrzosmark Media" });
  await inspect.focus();
  await page.keyboard.press("Enter");
  const other = page.getByRole("dialog", { name: "Wrzosmark Media" });
  await expect(other).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(other).toBeHidden();
  await expect(inspect).toBeFocused();
});

test("no ranks or award labels; near-ties read effectively equal with the gap; the clarifications log lists the seeded entries", async ({ page }) => {
  await page.goto(base);
  const main = page.locator("main");
  for (const word of [/\bwinner\b/i, /\bhighest score\b/i, /\bcheapest group-wide network\b/i, /\brank(ed)? (1|first)\b/i, /#\d\b/]) {
    await expect(main).not.toContainText(word);
  }
  await expect(rowCells(page, /^Weighted score/).nth(0)).toContainText(/Effectively equal on score: [\d.]+ points apart/);
  await expect(rowCells(page, /^Normalised annual cost/).nth(0)).toContainText(/Effectively equal on cost: [\d.]+% apart/);

  await page.getByRole("navigation", { name: "Show" }).getByRole("link", { name: "Clarifications log (2 open)" }).click();
  await expect(page).toHaveURL(/view=clarifications/);
  const log = page.getByRole("region", { name: /Clarifications log/ });
  await expect(log.getByRole("heading", { level: 3 })).toHaveText(["C-01", "C-02", "C-03"]);
  await expect(log).not.toContainText("No clarifications logged yet");
});
