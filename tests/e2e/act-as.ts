import type { Page } from "@playwright/test";

/** Picks the acting user in the user menu at the bottom of the sidebar (D48), opening the menu first. */
export async function chooseUser(page: Page, label: string): Promise<void>{
  const menu = page.locator("#sidebar details").filter({ has: page.getByLabel("Acting as") });
  if (!(await menu.evaluate((d) => (d as HTMLDetailsElement).open))) await menu.locator("summary").click();
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.getByLabel("Acting as").selectOption({ label })]);
}
