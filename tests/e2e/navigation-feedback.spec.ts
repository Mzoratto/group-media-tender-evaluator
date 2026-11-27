import { expect, test, type Page } from "@playwright/test";
import { resetTestDatabase } from "../support/test-db";

test.beforeAll(resetTestDatabase);

// A slow first click (database waking up) must never look frozen: the clicked link shows "Loading…" until
// the next page arrives. As a waking database does, the test lets no prefetch through (a finished prefetch lets
// the router show the next page's loading state at once, so the link is never pending) and slows every
// navigation request. Installed before the first page load, so no prefetch can finish before the click: the
// tab test failed 5 times in 15 when its prefetch completed before a later-installed slowdown.

async function holdBackData(page: Page, ms: number): Promise<void> {
  await page.route(
    (url) => url.searchParams.has("_rsc"),
    async (route) => {
      if (route.request().headers()["next-router-prefetch"]) return route.abort();
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.continue();
    },
  );
}

test("the clicked tender chip shows a loading marker while the tender loads", async ({ page }) => {
  await holdBackData(page, 2000);
  await page.goto("/tenders");
  await expect(page.getByRole("heading", { name: "Offers received" })).toBeVisible({ timeout: 15_000 });
  const chip = page.getByRole("navigation", { name: "Tenders" }).getByRole("link", { name: /Sample: planted test cases/ });
  await chip.click();
  await expect(chip.getByRole("status")).toHaveText("Loading…");
  await expect(page.getByRole("heading", { level: 1, name: "Sample: planted test cases" })).toBeVisible({ timeout: 15_000 });
});

test("a clicked tender tab shows a loading marker while its page loads", async ({ page }) => {
  await holdBackData(page, 2000);
  await page.goto("/tenders");
  await expect(page.getByRole("heading", { name: "Offers received" })).toBeVisible({ timeout: 15_000 });
  const tab = page.getByRole("navigation", { name: "Tender" }).getByRole("link", { name: /^Scoring/ });
  await tab.click();
  await expect(tab.getByRole("status")).toHaveText("Loading…");
  await expect(page.getByRole("heading", { name: "Weighted score by country" })).toBeVisible({ timeout: 15_000 });
});
