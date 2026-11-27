import { expect, test } from "@playwright/test";
import { resetTestDatabase } from "../support/test-db";

test.beforeAll(resetTestDatabase);

test("benchmarks: filter the price database, then see offers against the group median", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/tenders");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /Rate benchmarks/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Rate benchmarks" })).toBeVisible();

  const filters = page.getByRole("form", { name: "Filter benchmarks" });
  await filters.getByLabel("Measure").selectOption({ label: "CPM" });
  await filters.getByLabel("Country").selectOption({ label: "Poland" });
  await filters.getByLabel("Channel or role").selectOption({ label: "Online video" });
  await filters.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/metric=cpm&country=PL&item=online_video/);

  // The records are closed by default; the medians-and-quartiles table is the page.
  const records = page.locator("details#records");
  await expect(records).not.toHaveAttribute("open");
  await records.locator("summary").click();
  const table = page.getByRole("table", { name: "Benchmark records" });
  const rows = table.locator("tbody tr");
  // Seed records for both years plus the reviewed online-video CPMs of every offer that covers Poland.
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) {
    await expect(row).toContainText("Poland");
    await expect(row).toContainText("Online video");
  }
  await expect(table.getByText("Contracted").first()).toBeVisible();
  await expect(table.getByText("Quoted").first()).toBeVisible();
  await expect(table.getByRole("link", { name: "Wrzosmark Media offer: CPM: online video" })).toBeVisible();

  // One like-for-like group (D37) in the summary: Poland, online video, PLN, latest year, with its median.
  const summary = page.getByRole("table", { name: "Benchmark medians and quartiles" }).locator("tbody tr");
  await expect(summary).toHaveCount(1);
  await expect(summary.first()).toContainText("Poland");
  await expect(summary.first()).toContainText("Online video");
  await expect(summary.first()).toContainText("PLN");

  await filters.getByLabel("Kind").selectOption({ label: "Contracted" });
  await filters.getByLabel("Year").selectOption({ index: 1 });
  await filters.getByRole("button", { name: "Filter" }).click();
  await expect(table.getByText("Quoted")).toHaveCount(0);

  await page.goto("/benchmarks?metric=day_rate&item=Nobody");
  await expect(page.getByText("No records match.")).toBeVisible();

  // Unfiltered, the records come 25 a page; the next page keeps the disclosure open.
  await page.goto("/benchmarks");
  await expect(page.locator("details#records")).not.toHaveAttribute("open");
  await page.locator("details#records summary").click();
  await expect(table.locator("tbody tr")).toHaveCount(25);
  await page.getByRole("navigation", { name: "Record pages" }).getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/rpage=2/);
  await expect(page.locator("details#records")).toHaveAttribute("open");
  await expect(table.locator("caption")).toContainText("Records 26–50 of");
  await expect(page.getByRole("navigation", { name: "Record pages" })).toContainText("Page 2 of");

  // The offer comparison sets each price against the group median, or says there is not enough data.
  await page.goto("/tenders");
  await page.getByRole("link", { name: /group media buying for a multi-market brand campaign/ }).click();
  await page.getByRole("link", { name: "Offers", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Offers and extraction review" })).toBeVisible();
  // The country switch in the tender header (D40); it is on every tab, so wait for the offers page first.
  await page.getByRole("navigation", { name: "Country view" }).getByRole("link", { name: "Poland" }).click();
  await expect(page.getByRole("heading", { name: "Pricing in Poland" })).toBeVisible();
  await expect(page.getByText(/^10\.0% below the group median CPM for online video in Poland \(n = 5, \d{4}\)$/)).toBeVisible();
  await expect(page.getByText("Group median day rate for Programmatic specialist (EUR): insufficient data (n = 2)")).toBeVisible();
});
