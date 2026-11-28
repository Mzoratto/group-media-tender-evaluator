import { expect, test } from "@playwright/test";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { resetTestDatabase } from "../support/test-db";

test.beforeAll(resetTestDatabase);

// The test server runs without live mode (no ENABLE_LIVE_LLM, no key): the upload page explains what live mode
// needs and offers no upload, and the Scoring page offers no live suggestions (slice 09).

test("the Offers tab links to the upload page, which explains offline mode and shows no upload controls", async ({ page }) => {
  await page.goto(`/tenders/${MAIN_TENDER_ID}/offers`);
  await expect(page.getByRole("heading", { name: "Offers and extraction review" })).toBeVisible();
  await page.getByRole("link", { name: "Add an offer" }).click();
  await expect(page).toHaveURL(`/tenders/${MAIN_TENDER_ID}/offers/new`);

  await expect(page.getByRole("heading", { name: "Add an offer" })).toBeVisible();
  const card = page.getByRole("region", { name: "Live extraction is off" });
  await expect(card).toBeVisible();
  const missing = card.getByRole("list", { name: "Missing environment variables" });
  for (const name of ["ENABLE_LIVE_LLM", "ANTHROPIC_API_KEY", "LLM_MODEL"]) await expect(missing).toContainText(name);
  await expect(card).toContainText("The seeded offers, their saved extractions and every other page keep working");

  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Add an offer" })).toHaveCount(0);
});

test("the Scoring page shows no Suggest score button offline", async ({ page }) => {
  await page.goto(`/tenders/${MAIN_TENDER_ID}/scoring`);
  await expect(page.getByRole("heading", { name: "Scores by criterion" })).toBeVisible();
  // Neither the button (named "Suggest a score: <criterion>, <agency>") nor its visible text is there.
  await expect(page.getByRole("button", { name: /^Suggest a score/ })).toHaveCount(0);
  await expect(page.getByText("Suggest score", { exact: true })).toHaveCount(0);
});
