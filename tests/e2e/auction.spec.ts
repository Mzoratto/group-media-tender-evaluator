import { expect, test } from "@playwright/test";
import { AUCTION_TENDER_TITLE } from "../../seed/data/auction";
import { resetTestDatabase } from "../support/test-db";

// E-auction log (slice 12): the seeded sample auction shows its bid matrix and the saving in CZK, EUR and %; the main
// tender has no auction yet. At 390 px the matrix scrolls inside its own box, never the page.

test.beforeAll(resetTestDatabase);

test("auction: the sample auction's matrix and savings, then the main tender's empty state", async ({ page }) => {
  await page.goto("/tenders");
  await page.getByRole("navigation", { name: "Tenders" }).getByRole("link", { name: AUCTION_TENDER_TITLE }).click();
  await expect(page.getByRole("heading", { level: 1, name: AUCTION_TENDER_TITLE })).toBeVisible();
  await page.getByRole("navigation", { name: "Tender" }).getByRole("link", { name: "Auction", exact: true }).click();

  await expect(page.getByText("Sample tender: this auction never counts in reports or savings figures.")).toBeVisible();
  await expect(page.getByText("Closed: read-only")).toBeVisible();
  await expect(page.getByText("Award still goes through the decision memo's named approval.")).toBeVisible();

  const matrix = page.getByRole("table", { name: "Bids by participant and round, in CZK" });
  await expect(matrix.getByRole("columnheader")).toHaveText(["Participant", "Round 1 (CZK)", "Round 2 (CZK)", "Round 3 (CZK)", "Final bid (CZK)"]);
  await expect(matrix.getByRole("rowheader", { name: "Haldrimore Productions" })).toBeVisible();
  await expect(matrix.getByText("Lowest in round 1")).toHaveCount(1);
  await expect(matrix.getByRole("row", { name: /Vesperlund Print & Build/ })).toContainText("Lowest in round 1");
  await expect(matrix.getByRole("row", { name: /Haldrimore Productions/ })).toContainText("Lowest final bid");

  const savings = page.getByRole("region", { name: "Saving" });
  await expect(savings).toContainText("140,000.00 CZK");
  await expect(savings).toContainText("5,600.00 EUR");
  await expect(savings).toContainText("140,000.00 CZK / 25.00 CZK per EUR = 5,600.00 EUR");
  await expect(savings).toContainText("5.88%");
  await expect(savings).toContainText("lowest opening bid − lowest final bid");
  // A closed auction has no forms.
  await expect(page.getByRole("form", { name: "Record a round" })).toHaveCount(0);

  // Phone width: no page-level horizontal scroll; the matrix scrolls inside its box.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tenders");
  await page.getByRole("link", { name: /group media buying for a multi-market brand campaign/ }).click();
  await page.getByRole("navigation", { name: "Tender" }).getByRole("link", { name: "Auction", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No auction recorded" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Record an auction" })).toBeVisible();
  await expect(page.getByText("Sample tender: this auction never counts in reports or savings figures.")).toHaveCount(0);
});
