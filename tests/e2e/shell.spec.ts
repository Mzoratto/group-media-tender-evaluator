import { expect, test } from "@playwright/test";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { resetTestDatabase } from "../support/test-db";
import { chooseUser } from "./act-as";

// DS1 (D47, D48): the sidebar, the user menu and the phone menu.
test.beforeAll(resetTestDatabase);

test("the sidebar reaches every page and marks where you are", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/tenders");
  await expect(page).toHaveURL(new RegExp(`/tenders/${MAIN_TENDER_ID}$`));
  const nav = page.getByRole("navigation", { name: "Main" });
  const pages: [RegExp, string][] = [
    [/^Agencies/, "Agencies"],
    [/^Rate benchmarks/, "Rate benchmarks"],
    [/^Audit log/, "Audit log"],
    [/^Checklists/, "Country checklists"],
    [/^Active tenders/, "2027 group media buying for a multi-market brand campaign"],
  ];
  for (const [link, heading] of pages) {
    await nav.getByRole("link", { name: link }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(nav.getByRole("link", { name: link })).toHaveAttribute("aria-current", "page");
  }
  // Every page says it is a demo with fictional data (the sidebar copy at this width; the top bar's on phones).
  await expect(page.getByText("Demo · fictional data").filter({ visible: true })).toBeVisible();
});

test("the user menu switches who is acting and leads to the profile", async ({ page }) => {
  await page.goto("/agencies");
  await chooseUser(page, "Zofia Brzezińska · Marketing Manager Poland");
  await page.reload();
  const menu = page.locator("#sidebar summary");
  await expect(menu).toContainText("Zofia Brzezińska");
  await menu.click();
  await expect(page.locator("#sidebar")).toContainText("Home country: Poland");
  await page.getByRole("link", { name: /Profile and home country/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your profile" })).toBeVisible();
});

test("on a phone the menu opens and closes from the keyboard, with no sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tenders");
  await expect(page.getByRole("heading", { name: "Offers received" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const button = page.getByRole("button", { name: "Menu" });
  const sidebar = page.locator("#sidebar");
  await expect(sidebar).toBeHidden();
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expect(sidebar.getByRole("link", { name: /^Agencies/ })).toBeVisible();
  await page.keyboard.press("Tab");
  // The dashboard is the first item since slice 11.
  await expect(sidebar.getByRole("link", { name: /^Dashboard/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(sidebar).toBeHidden();
  await expect(button).toBeFocused();

  // Following a link closes the menu.
  await page.keyboard.press("Enter");
  await sidebar.getByRole("link", { name: /^Agencies/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Agencies" })).toBeVisible();
  await expect(sidebar).toBeHidden();
});
