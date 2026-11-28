import { expect, test } from "@playwright/test";
import { resetTestDatabase } from "../support/test-db";
import { chooseUser } from "./act-as";

// Contract tracker (slice 10): the notice deadline windows, the passed deadline's consequence, then add, edit,
// audit and archive as procurement; other roles see the form but cannot save.

test.beforeAll(resetTestDatabase);

test("contracts: windows, a passed deadline, then add, edit, audit and archive", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/tenders");
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /Contracts/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contracts" })).toBeVisible();

  // The passed deadline on a contract that renews automatically says what follows from it.
  await expect(page.getByText(/^Notice deadline passed 21 days ago · renews automatically on \d{1,2} \w{3,4} \d{4} for 12 months$/).first()).toBeVisible();

  const windows = page.getByRole("navigation", { name: "Notice deadline window" });
  await windows.getByRole("link", { name: /Within 90 days/ }).click();
  await expect(page).toHaveURL(/window=within_90/);
  const within90 = page.getByRole("table", { name: "Within 90 days" });
  await expect(within90.getByRole("link", { name: /^Edit / })).toHaveCount(3);
  for (const supplier of ["Brindlequay Creative", "Tarnhollow Productions", "Fenwarrow Sports Rights"]) {
    await expect(within90.getByRole("link", { name: supplier, exact: true })).toBeVisible();
  }
  // Each row carries its action date and how far away it is.
  await expect(within90.getByText(/^in \d+ days$/)).toHaveCount(3);

  // Add a contract in Poland: the rate fields appear for PLN, and the deadline is previewed.
  await page.getByRole("link", { name: "Add contract" }).click();
  const form = page.getByRole("form", { name: "New contract" });
  await form.getByLabel("Supplier").fill("E2E Supplier");
  await form.getByLabel("Country").selectOption({ label: "Poland (PLN)" });
  await form.getByLabel("Category").selectOption({ label: "Creative" });
  await form.getByLabel("Annual value (PLN)").fill("300000");
  await form.getByLabel("PLN per EUR").fill("4.3");
  await form.getByLabel("Start date").fill("2026-01-01");
  await form.getByLabel("End date").fill("2099-12-31");
  await form.getByLabel("Notice period (days)").fill("60");
  await expect(form.getByText(/^Notice deadline 1 Nov 2099, in \d+ days · ends on 31 Dec 2099$/)).toBeVisible();
  await form.getByRole("button", { name: "Add contract" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Added E2E Supplier.");
  await expect(page.getByRole("table", { name: "Later" }).getByRole("link", { name: "E2E Supplier", exact: true })).toBeVisible();

  // Edit: an end date 100 days from now (notice 60) moves it into "Within 90 days".
  await page.getByRole("link", { name: "E2E Supplier", exact: true }).first().click();
  const edit = page.getByRole("form", { name: "Contract" });
  const end = new Date(Date.now() + 100 * 86_400_000).toISOString().slice(0, 10);
  await edit.getByLabel("End date").fill(end);
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit.getByRole("status")).toHaveText("Saved as Petra Valentová.");
  await page.getByRole("link", { name: "← All contracts" }).click();
  await expect(page.getByRole("table", { name: "Within 90 days" }).getByRole("link", { name: "E2E Supplier", exact: true })).toBeVisible();

  // The audit log names the contract and the field.
  await page.goto("/audit?entity=contract");
  const audit = page.getByRole("table", { name: "Recorded changes" });
  await expect(audit.getByText("Contract · E2E Supplier").first()).toBeVisible();
  await expect(audit.getByText("End date")).toBeVisible();

  // Archive: out of the windows, listed apart.
  await page.goto("/contracts");
  await page.getByRole("link", { name: "E2E Supplier", exact: true }).first().click();
  await page.getByRole("button", { name: "Archive contract" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Archived E2E Supplier.");
  // Archived contracts are hidden from the windows until asked for.
  await expect(page.getByRole("link", { name: "E2E Supplier", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Show archived contracts" }).click();
  await expect(page.getByRole("table", { name: "Archived contracts" }).getByRole("link", { name: "E2E Supplier", exact: true })).toBeVisible();
});

test("contracts: other roles see the form disabled, with who can change it", async ({ page }) => {
  await page.goto("/contracts");
  await chooseUser(page, "Ana Popescu · Group Marketing Director");
  await page.getByRole("link", { name: "Brindlequay Creative", exact: true }).first().click();
  const edit = page.getByRole("form", { name: "Contract" });
  await expect(edit.getByText(/Only the procurement role \(Petra Valentová, Martin Krejčí\) adds and changes contracts/)).toBeVisible();
  await expect(edit.getByLabel("Supplier")).toBeDisabled();
  await expect(edit.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Archive contract" })).toBeDisabled();
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
});

test("contracts: the country filter narrows the list, the window counts and the sidebar count", async ({ page }) => {
  const main = page.getByRole("main");
  const countries = page.getByRole("navigation", { name: "Country view" });
  const windows = page.getByRole("navigation", { name: "Notice deadline window" });
  const sidebarContracts = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /Contracts/ });

  // A group user (no home country) sees all ten by default and with ?country=all.
  await page.goto("/contracts");
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
  await page.goto("/contracts");
  await expect(countries.getByRole("link", { name: "All countries" })).toHaveAttribute("aria-current", "true");
  await expect(windows.getByRole("link", { name: /^All/ })).toContainText("10");
  await expect(sidebarContracts).toContainText("10");
  await page.goto("/contracts?country=all");
  await expect(countries.getByRole("link", { name: "All countries" })).toHaveAttribute("aria-current", "true");
  await expect(windows.getByRole("link", { name: /^All/ })).toContainText("10");
  await expect(sidebarContracts).toContainText("10");

  // Poland: Skelloway (passed) and Ashkelmo only; the window tabs and the sidebar count follow, links keep the filter.
  await countries.getByRole("link", { name: "Poland" }).click();
  await expect(page).toHaveURL(/country=PL/);
  await expect(countries.getByRole("link", { name: "Poland" })).toHaveAttribute("aria-current", "true");
  await expect(main.getByRole("link", { name: "Skelloway Data Systems", exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "Ashkelmo Sponsorship Partners", exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "Brindlequay Creative", exact: true })).toHaveCount(0);
  await expect(main.getByRole("table").getByRole("link", { name: /^Edit / })).toHaveCount(2);
  await expect(windows.getByRole("link", { name: /^All/ })).toContainText("2");
  await expect(windows.getByRole("link", { name: /Notice deadline passed/ })).toContainText("1");
  await expect(windows.getByRole("link", { name: /Within 90 days/ })).toContainText("0");
  await expect(sidebarContracts).toContainText("2");
  await windows.getByRole("link", { name: /Notice deadline passed/ }).click();
  await expect(page).toHaveURL(/window=passed/);
  await expect(page).toHaveURL(/country=PL/);
  await page.getByRole("link", { name: "Show archived contracts" }).click();
  await expect(page).toHaveURL(/country=PL/);

  // Zofia (home Poland) gets Poland by default, and the sidebar count with it.
  await chooseUser(page, "Zofia Brzezińska · Marketing Manager Poland");
  await page.goto("/contracts");
  await expect(countries.getByRole("link", { name: "Poland" })).toHaveAttribute("aria-current", "true");
  await expect(windows.getByRole("link", { name: /^All/ })).toContainText("2");
  await expect(sidebarContracts).toContainText("2");
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
});

test("contracts: adding and archiving return to the country view the user was in", async ({ page }) => {
  await page.goto("/tenders");
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
  await page.goto("/contracts?country=PL");
  const poland = page.getByRole("navigation", { name: "Country view" }).getByRole("link", { name: "Poland" });

  await page.getByRole("link", { name: "Add contract" }).click();
  await expect(page).toHaveURL(/\/contracts\/new\?country=PL$/);
  const form = page.getByRole("form", { name: "New contract" });
  await form.getByLabel("Supplier").fill("E2E Polish Supplier");
  await form.getByLabel("Country").selectOption({ label: "Poland (PLN)" });
  await form.getByLabel("Category").selectOption({ label: "Production" });
  await form.getByLabel("Annual value (PLN)").fill("120000");
  await form.getByLabel("PLN per EUR").fill("4.3");
  await form.getByLabel("Start date").fill("2026-01-01");
  await form.getByLabel("End date").fill("2099-12-31");
  await form.getByLabel("Notice period (days)").fill("30");
  await form.getByRole("button", { name: "Add contract" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Added E2E Polish Supplier.");
  await expect(page).toHaveURL(/[?&]added=[0-9a-f-]+/);
  await expect(page).toHaveURL(/[?&]country=PL/);
  await expect(poland).toHaveAttribute("aria-current", "true");

  await page.getByRole("link", { name: "E2E Polish Supplier", exact: true }).first().click();
  await expect(page).toHaveURL(/country=PL/);
  await page.getByRole("button", { name: "Archive contract" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Archived E2E Polish Supplier.");
  await expect(page).toHaveURL(/[?&]archivedId=[0-9a-f-]+/);
  await expect(page).toHaveURL(/[?&]country=PL/);
  await expect(poland).toHaveAttribute("aria-current", "true");

  // Restoring from the notice keeps the view too.
  await page.getByRole("main").getByRole("status").getByRole("link").click();
  await page.getByRole("button", { name: "Restore contract" }).click();
  await expect(page).toHaveURL(/[?&]restored=1/);
  await expect(page).toHaveURL(/[?&]country=PL/);
});
