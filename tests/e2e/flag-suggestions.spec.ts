import { expect, test, type Page } from "@playwright/test";
import { seedUuid } from "../../seed/ids";
import { SAMPLE_AGENCY, SAMPLE_TENDER_ID } from "../../seed/data/sample-tender";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { resetTestDatabase } from "../support/test-db";
import { chooseUser } from "./act-as";

// D28/D29: provenance of fields and flags, and LLM flag suggestions a person confirms or dismisses with a reason.
// Starts from the seeded state: the planted sample offer has three pending suggestions.
test.beforeAll(resetTestDatabase);

const sample = `/tenders/${SAMPLE_TENDER_ID}`;
const sampleOffer = seedUuid(`offer:${SAMPLE_TENDER_ID}:${SAMPLE_AGENCY.key}`);
const planted = "planted test case (hand-written, never re-recorded)";
const reviewScreen = `${sample}/offers/${sampleOffer}?country=all`;

const disagreements = (page: Page) => page.getByRole("region", { name: "Disagreements" });

test("the Offers tab names the source of the fields and of the flags", async ({ page }) => {
  await page.goto(`${sample}/offers?country=all`);
  const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: SAMPLE_AGENCY.name }) });
  await expect(card).toContainText(`Fields: ${planted}`);
  await expect(card).toContainText(`Flags: code rules; suggestions ${planted}`);

  // The main offers use the committed recordings: fields from the fields model, suggestions from the flags model.
  await page.goto(`/tenders/${MAIN_TENDER_ID}/offers?country=all`);
  await expect(page.getByText(/^Fields: saved \(recorded from \S+ on \d{4}-\d{2}-\d{2}\)$/)).toHaveCount(4);
  await expect(page.getByText(/^Flags: code rules; suggestions saved \(recorded from \S+ on \d{4}-\d{2}-\d{2}\)$/)).toHaveCount(4);
});

test("the workspace shows, for each offer, the source of its fields and of its flags", async ({ page }) => {
  await page.goto(`${sample}?country=all`);
  const row = page.getByRole("table", { name: "Comparison matrix" }).getByRole("row", { name: /^Extracted by/ });
  await expect(row).toContainText(`Fields: ${planted}`);
  await expect(row).toContainText(`Flags: code rules; suggestions ${planted}`);
  await page.goto(`/tenders/${MAIN_TENDER_ID}?country=all`);
  const main = page.getByRole("table", { name: "Comparison matrix" }).getByRole("row", { name: /^Extracted by/ }).getByRole("cell");
  await expect(main).toHaveCount(4);
  for (const cell of await main.all()) await expect(cell).toContainText(/Fields: saved \(recorded from [\s\S]*Flags: code rules; suggestions saved \(recorded from/);
});

test("a recorded flag the rules also raise agrees: no disagreement, and it can be confirmed", async ({ page }) => {
  // Recording of 2026-11-28 (Haiku for both, D57): for Oltenvia's shared campaign data the flags model suggests
  // "Ownership not solely with the client", which the ownership rule (D56) also raises.
  await page.goto(`/tenders/${MAIN_TENDER_ID}/offers?country=all`);
  await page.getByRole("link", { name: "Review fields of Oltenvia Media" }).click();
  await expect(page.getByRole("heading", { name: "Oltenvia Media", level: 2 })).toBeVisible();
  await expect(disagreements(page)).toHaveCount(0);
  await page.goto(`/tenders/${MAIN_TENDER_ID}/compliance?country=all`);
  const region = page.getByRole("region", { name: "Flag suggestions for Oltenvia Media" });
  await expect(region).toContainText("Suggestion: Ownership not solely with the client");
  await expect(region).toContainText("campaign data is shared between the client and the agency");
  await expect(region.getByRole("form", { name: /Ownership not solely with the client/ }).getByRole("button", { name: "Confirm", exact: true })).toBeEnabled();
});

test("the review screen lists the two disagreements above the field list, each with the field it contradicts", async ({ page }) => {
  await page.goto(reviewScreen);
  await expect(page.getByText(`Flags: code rules; suggestions ${planted}`)).toBeVisible();
  const region = disagreements(page);
  await expect(region).toBeVisible();
  const items = region.getByRole("list", { name: "Disagreements to resolve" }).getByRole("listitem");
  await expect(items).toHaveCount(2);
  const rebates = items.filter({ hasText: "Retained rebates" });
  await expect(rebates).toContainText("Contradicts the field Rebates: No volume rebates received");
  await expect(rebates).toContainText("Volume rebates: none are received from media owners.");
  await expect(rebates).toContainText("Quote found in document");
  const renewal = items.filter({ hasText: "Automatic renewal" });
  await expect(renewal).toContainText("Contradicts the field Term and termination");
  await expect(renewal).toContainText("Quote not found in document");

  // Above the field list.
  const regionBox = await region.boundingBox();
  const fieldsBox = await page.getByRole("navigation", { name: "Fields" }).boundingBox();
  expect(regionBox && fieldsBox && regionBox.y + regionBox.height <= fieldsBox.y).toBe(true);

  // "Correct the field" selects that field on this screen.
  await rebates.getByRole("link", { name: /^Correct the field/ }).click();
  await expect(page).toHaveURL(/field=/);
  await expect(page.getByRole("heading", { name: /^Rebates/, level: 2 })).toBeVisible();
});

test("Compliance: an agreeing suggestion is confirmed with a reason; a disagreement cannot be confirmed and is dismissed", async ({ page }) => {
  await page.goto(`${sample}/compliance?country=all`);
  await chooseUser(page, "Martin Krejčí · Group Procurement Lead");
  const suggestions = page.getByRole("region", { name: `Flag suggestions for ${SAMPLE_AGENCY.name}` });
  await expect(suggestions).toContainText(`Suggested by ${planted}`);
  await expect(suggestions).toContainText("Suggestion: Payment terms shorter than requested");

  const payment = suggestions.getByRole("form", { name: /Payment terms shorter than requested/ });
  const confirmReason = "45 days is shorter than the 60 days requested.";
  await payment.getByLabel("Reason (required)").fill(confirmReason);
  await payment.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(payment.getByRole("status")).toContainText("Confirmed, saved as Martin Krejčí.");
  await expect(suggestions).toContainText(`Confirmed by Martin Krejčí: ${confirmReason}`);

  const rebates = suggestions.getByRole("form", { name: /Retained rebates/ });
  await expect(rebates.getByRole("button", { name: "Confirm", exact: true })).toBeDisabled();
  await expect(rebates).toContainText("Correct the field first, or dismiss");
  await expect(rebates.getByRole("link", { name: "Open the field" })).toHaveAttribute("href", new RegExp(`/offers/${sampleOffer}\\?show=all&field=`));
  const dismissReason = "The offer states no rebates are received; the field is right.";
  await rebates.getByLabel("Reason (required)").fill(dismissReason);
  await rebates.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(rebates.getByRole("status")).toContainText("Dismissed, saved as Martin Krejčí.");
  await expect(suggestions).toContainText(`Dismissed by Martin Krejčí: ${dismissReason}`);

  // The review screen now lists only the remaining disagreement.
  await page.goto(reviewScreen);
  const items = disagreements(page).getByRole("list", { name: "Disagreements to resolve" }).getByRole("listitem");
  await expect(items).toHaveCount(1);
  await expect(items).toContainText("Automatic renewal");
  await expect(disagreements(page)).not.toContainText("Retained rebates");

  // The audit log records the decision with its reason. The log is not reset between runs (it keeps history), so
  // check the newest matching row.
  await page.goto(`/audit?tender=${SAMPLE_TENDER_ID}`);
  const row = page.getByRole("table", { name: "Recorded changes" }).getByRole("row").filter({ hasText: "Flag suggestion" }).filter({ hasText: dismissReason }).first();
  await expect(row).toContainText("Martin Krejčí");
  await expect(row).toContainText("dismissed");
});
