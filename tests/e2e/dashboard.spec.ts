import { expect, test } from "@playwright/test";
import { resetTestDatabase } from "../support/test-db";
import { chooseUser } from "./act-as";

// Slice 11: the dashboard on the seed. Every figure links to its page; charts have a table beside them; figures that
// cannot be computed say why; the country view narrows everything and defaults to the user's home country.
test.beforeAll(resetTestDatabase);

test("dashboard: seeded figures, their links, the table alternative and the empty states", async ({ page }) => {
  await page.goto("/tenders");
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
  await page.goto("/");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");

  const spend = main.getByRole("region", { name: "Spend from signed contracts" });
  await expect(spend.getByRole("link", { name: "3,154,534.88 EUR" })).toHaveAttribute("href", "/contracts");
  await expect(spend.getByRole("list", { name: "Annual value by country" }).getByRole("link", { name: "Romania" })).toHaveAttribute("href", "/contracts?country=RO");
  await expect(spend.getByText("1,010,000.00 EUR · 5,050,000.00 RON")).toBeVisible();

  // The chart's table, opened from the keyboard.
  const byCountry = spend.getByText("Show as table").first();
  await byCountry.focus();
  await page.keyboard.press("Enter");
  const table = spend.getByRole("table", { name: "Annual contracted value by country" });
  await expect(table.getByRole("row", { name: /Romania/ })).toContainText("5,050,000.00 RON");
  await expect(table.getByRole("row", { name: /Total/ })).toContainText("3,154,534.88 EUR");

  // Two separate figures in two sections: the completed tender's approved saving against its baseline, and its
  // negotiation saving against Adrivale's first offer. They are never added together.
  const baseline = main.getByRole("region", { name: "Savings against each tender's baseline" });
  await expect(baseline.getByText("Insufficient data: no approved award yet.")).toBeVisible();
  await expect(baseline.getByRole("link", { name: "DEMO-2027-01" })).toHaveAttribute("href", /\/tenders\/[0-9a-f-]+\/memo$/);
  const approved = baseline.getByRole("table", { name: "Savings against each tender's baseline" }).getByRole("row", { name: /DEMO-2027-03/ });
  await expect(approved).toContainText("Adrivale Media alone");
  await expect(approved).toContainText("Approved by Martin Krejčí");
  await expect(approved).toContainText("770,000.00 EUR");
  await expect(approved).toContainText("724,663.77 EUR");
  await expect(approved).toContainText("45,336.23 EUR");
  await expect(approved).toContainText("5.89%");
  const negotiation = main.getByRole("region", { name: "Negotiation savings against first offers" });
  const adrivale = negotiation.getByRole("row", { name: /Adrivale Media/ });
  await expect(adrivale).toContainText("729,163.77 EUR");
  await expect(adrivale).toContainText("4,500.00 EUR");
  await expect(adrivale).toContainText("0.62%");
  await expect(negotiation.getByRole("link", { name: "Adrivale Media" })).toHaveAttribute("href", /\/tenders\/[0-9a-f-]+\/negotiation#offer-[0-9a-f-]+$/);
  await expect(negotiation).not.toContainText("45,336.23");
  await expect(baseline).not.toContainText("4,500.00");

  const progress = main.getByRole("region", { name: "Tenders in progress" });
  await expect(progress.getByRole("listitem")).toHaveCount(1);
  await expect(progress).toContainText("DEMO-2027-01");
  await expect(progress).toContainText("In evaluation");
  // Neither sample tender counts anywhere.
  await expect(main).not.toContainText("DEMO-2027-00");
  await expect(main).not.toContainText("DEMO-2027-02");

  const windows = main.getByRole("region", { name: "Contracts by notice window" });
  await expect(windows.getByRole("list", { name: "Contracts by notice window" }).getByRole("link", { name: "Within 90 days" })).toHaveAttribute("href", "/contracts?window=within_90");
  await expect(windows.getByText("3 contracts")).toBeVisible();

  // The country view narrows the figures and keeps the country on every link.
  await page.getByRole("navigation", { name: "Country view" }).getByRole("link", { name: "Poland" }).click();
  await expect(page).toHaveURL(/[?&]country=PL/);
  await expect(spend.getByRole("link", { name: "539,534.88 EUR" })).toBeVisible();
  await expect(windows.getByRole("list", { name: "Contracts by notice window" }).getByRole("link", { name: "Notice deadline passed" })).toHaveAttribute(
    "href",
    "/contracts?window=passed&country=PL",
  );
});

test("dashboard: a user with a home country gets that country by default", async ({ page }) => {
  await page.goto("/tenders");
  await chooseUser(page, "Zofia Brzezińska · Marketing Manager Poland");
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Country view" }).getByRole("link", { name: "Poland" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("region", { name: "Spend from signed contracts" }).getByRole("link", { name: "539,534.88 EUR" })).toBeVisible();
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
});
