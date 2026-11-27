import { expect, test, type Page } from "@playwright/test";
import { resetTestDatabase } from "../support/test-db";

test.beforeAll(resetTestDatabase);

// A slow first click (database waking up) must never look frozen: the clicked link shows "Loading…" until
// the next page arrives. The test holds back every data request, prefetches included, as a waking database
// does: a prefetch that had already finished would let the router show the next page's loading state at once.

async function slowNavigations(page: Page, ms: number): Promise<void> {
  await page.route(
    (url) => url.searchParams.has("_rsc"),
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      await route.continue();
    },
  );
}

test("the clicked tender link shows a loading marker while the tender loads", async ({ page }) => {
  await slowNavigations(page, 2000);
  await page.goto("/tenders");
  const link = page.getByRole("link", { name: /group media buying for a multi-market brand campaign/ });
  await link.click();
  await expect(link.getByRole("status")).toHaveText("Loading…");
  await expect(page.getByRole("heading", { name: "Offers received" })).toBeVisible({ timeout: 15_000 });
});

test("a clicked tender tab shows a loading marker while its page loads", async ({ page }) => {
  await page.goto("/tenders");
  await page.getByRole("link", { name: /group media buying for a multi-market brand campaign/ }).click();
  await expect(page.getByRole("heading", { name: "Offers received" })).toBeVisible();
  await slowNavigations(page, 2000);
  const tab = page.getByRole("navigation", { name: "Tender" }).getByRole("link", { name: /^Scoring/ });
  await tab.click();
  await expect(tab.getByRole("status")).toHaveText("Loading…");
  await expect(page.getByRole("heading", { name: "Weighted score by country" })).toBeVisible({ timeout: 15_000 });
});
