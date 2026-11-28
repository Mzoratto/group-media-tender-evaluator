import { expect, test } from "@playwright/test";
import { resetTestDatabase } from "../support/test-db";

// Slice 08: a small RFQ set up through the form, then briefed. The reset removes tenders made by earlier runs.
test.beforeAll(resetTestDatabase);

test("create a small RFQ (Czech Republic, Slovakia), generate the brief, edit and save it, see it on reload", async ({ page }) => {
  await page.goto("/tenders");
  await page.getByRole("navigation", { name: "Tenders" }).getByRole("link", { name: "New tender", exact: true }).click();
  await expect(page.getByRole("heading", { name: "New tender", level: 1 })).toBeVisible();
  const form = page.getByRole("form", { name: "New tender" });
  const reference = await form.getByLabel("Reference").inputValue();
  expect(reference).toMatch(/^DEMO-\d{4}-\d{2}$/);
  // There is no way to make a test sample here (D22).
  await expect(form.getByText(/sample/i)).toHaveText(["The reference is fictional and stored with the tender (D49). New tenders are never test samples."]);

  await form.getByLabel("Title").fill("Czech and Slovak spring campaign");
  await form.getByLabel("RFQ").check();
  await form.getByLabel("Czech Republic").check();
  await form.getByLabel("Slovakia").check();
  await form.getByLabel("Annual net media budget (CZK)").fill("20000000");
  await form.getByLabel("Annual net media budget (EUR)").fill("800000");
  // Live sums: a split over 100, then back.
  await form.getByLabel("TV % of the Czech Republic budget").fill("45");
  await expect(form.getByText("Czech Republic channel split:").locator("..")).toContainText("25.00% over 100");
  await form.getByLabel("TV % of the Czech Republic budget").fill("40");
  await form.getByLabel("Out-of-home % of the Czech Republic budget").fill("0");
  await expect(form.getByText("Czech Republic channel split:").locator("..")).toContainText("Sums to 100%");
  // The CZK rate is suggested from the latest tender; weights start at 100.
  await expect(form.getByLabel("CZK per EUR")).toHaveValue("25");
  await expect(form.getByText("Criteria weights:").locator("..")).toContainText("Sums to 100 points");
  await form.getByLabel("Baseline (EUR)").fill("1500000");
  await form.getByLabel("What it is").fill("2026 contracted rates applied to the 2027 plan");

  // Weights that do not sum to 100 are refused, and the summary takes focus.
  await form.getByLabel("Weight").first().fill("35");
  await form.getByRole("button", { name: "Create tender" }).click();
  await expect(form.getByRole("alert").first()).toBeFocused();
  await expect(form.getByText("The weights must sum to 100; they sum to 95.")).toBeVisible();
  await form.getByLabel("Weight").first().fill("40");
  await form.getByRole("button", { name: "Create tender" }).click();

  await expect(page).toHaveURL(/\/setup\?created=1$/);
  await expect(page.getByRole("status").filter({ hasText: `Tender ${reference} created` })).toBeVisible();
  // A real tender: with the others, not under Test samples; a switch for its two countries.
  await expect(page.getByRole("navigation", { name: "Tenders" }).getByRole("link", { name: new RegExp(`^${reference} — Czech and Slovak spring campaign`) })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Tenders" }).getByText("Test samples").locator("..").getByText(reference)).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Country view" }).getByRole("link")).toHaveText([/All/, /Czech|CZ/, /Slovakia|SK/]);

  // The draft brief.
  await page.getByRole("navigation", { name: "Tender" }).getByRole("link", { name: "Brief" }).click();
  await expect(page.getByRole("heading", { name: "No draft yet" })).toBeVisible();
  await page.getByRole("button", { name: "Generate draft" }).click();
  const draft = page.getByLabel("Draft brief (markdown)");
  await expect(draft).toHaveValue(/^# Request for quotation: Czech and Slovak spring campaign/);
  // The form starts each country at 20% per channel; TV went to 40 and out-of-home to 0.
  await expect(draft).toHaveValue(/\| Czech Republic \| CZK \| 20,000,000\.00 CZK \| 40% \| 20% \| 20% \| 20% \| 0% \|/);
  await expect(draft).toHaveValue(/\| Price \| Commercial \| Price formula/);
  const text = await draft.inputValue();
  await draft.fill(`${text}\n\nQuestions to the procurement contact named in the cover email.`);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved as" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Draft brief (markdown)")).toHaveValue(/Questions to the procurement contact named in the cover email\.$/);
  await expect(page.getByText("· edited since")).toBeVisible();

  // The workspace and the upload page work from the start (offline here: the page says what live mode needs).
  await page.getByRole("navigation", { name: "Tender" }).getByRole("link", { name: "Workspace" }).click();
  await expect(page.getByText("No offers yet").first()).toBeVisible();
  await page.goto(page.url().replace(/\?.*$/, "") + "/offers/new");
  await expect(page.getByRole("heading", { name: "Live extraction is off" })).toBeVisible();
});
