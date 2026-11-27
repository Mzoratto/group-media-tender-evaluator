import { expect, type Page } from "@playwright/test";

/** The memo in print media: one A4 page (≈ 703 × 1032 px at 96 dpi, 12 mm margins) with the items the owner requires. */
export async function expectPrintedMemo(page: Page): Promise<void> {
  const memo = page.getByRole("article", { name: "Decision memo" });
  const header = memo.locator("header p").first();
  await expect(header).toContainText(/group media buying for a multi-market brand campaign · \d{1,2} \w{3} \d{4}/);
  await expect(header).toContainText("Demo with fictional data");
  for (const line of ["Ombrevale Media Network alone: 1 agency to manage.", "Tessaride Collective alone: 1 agency to manage.", "Best mix (4 agencies): 4 agencies to manage."]) {
    await expect(memo.getByText(line, { exact: true })).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(1032);
}
