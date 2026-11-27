import { expect, test } from "@playwright/test";

// The three-minute demo path. Each slice extends this walk; it must pass with no API key.

test("demo path: seeded tender, four offers, cost normalisation", async ({ page }) => {
  // Step 1: open the seeded tender and see four offers side by side.
  await page.goto("/");
  await expect(page).toHaveURL(/\/tenders$/);
  await expect(page.getByText("Demo with fictional data").first()).toBeVisible();
  await expect(page.getByText(/Offline/).first()).toBeVisible();

  await page.getByRole("link", { name: /group media buying for a multi-market brand campaign/ }).click();
  const offers = page.getByRole("region", { name: "Offers received" });
  for (const agency of ["Ombrevale Media Network", "Tessaride Collective", "Wrzosmark Media", "Oltenvia Media"]) {
    await expect(offers.getByRole("heading", { name: agency })).toBeVisible();
  }
  await expect(offers.getByRole("article")).toHaveCount(4);

  // Step 3: cost normalisation with formula, rate and scenario switch.
  await page.getByRole("link", { name: "Costs", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Cost normalisation" })).toBeVisible();
  const totals = page.getByRole("table", { name: "Annual cost by country" });
  await expect(totals.getByRole("columnheader", { name: /Ombrevale Media Network.*\(EUR\)/ })).toBeVisible();
  await expect(totals.getByText("55,995,000.00 CZK / 25.00 CZK per EUR").first()).toBeVisible();

  // The retained-rebate flag shows once, in Ombrevale's column header, not in every country cell.
  await expect(totals.getByText(/Retained rebates: not subtracted/)).toHaveCount(1);
  await expect(totals.getByRole("columnheader", { name: /Ombrevale.*Retained rebates/ })).toBeVisible();

  // Summary strip above the table: group totals, and which single network is cheapest in this scenario.
  const summary = page.getByRole("region", { name: "Group totals" });
  await expect(summary).toContainText("Expected scenario");
  await expect(summary.getByRole("listitem").filter({ hasText: "Tessaride Collective" })).toContainText(
    "Cheapest group-wide network",
  );

  // Channel split drawn per country.
  await expect(page.getByRole("img", { name: /Czech Republic channel split: TV 40\.0%/ })).toBeVisible();

  const groupRow = totals.getByRole("row", { name: /Group total/ });
  const expectedTotal = await groupRow.textContent();

  await page.getByRole("link", { name: /Low/ }).click();
  await expect(page).toHaveURL(/scenario=low/);
  await expect(page.getByRole("link", { name: /Low/ })).toHaveAttribute("aria-current", "page");
  await expect(groupRow).not.toHaveText(expectedTotal ?? "");
  // With −20% volume the commission network becomes the cheaper single network.
  await expect(summary).toContainText("Low scenario");
  await expect(summary.getByRole("listitem").filter({ hasText: "Ombrevale Media Network" })).toContainText(
    "Cheapest group-wide network",
  );

  await page.getByRole("link", { name: /High/ }).click();
  await expect(page).toHaveURL(/scenario=high/);
  await expect(page.getByText("Demo with fictional data").first()).toBeVisible();
});
