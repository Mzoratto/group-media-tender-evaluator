import { expect, test, type Page } from "@playwright/test";
import { offerFieldId, offerId } from "../../seed/data/offers";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { onTestDatabase, resetTestDatabase } from "../support/test-db";
import { chooseUser } from "./act-as";

// Slice 07b, D40–D43: the country view. Starts from the seeded state.
test.beforeAll(resetTestDatabase);

const base = `/tenders/${MAIN_TENDER_ID}`;
const COUNTRY_NAMES = ["Czech Republic", "Slovakia", "Poland", "Romania", "Croatia", "Montenegro", "Lithuania"];
// SK, HR, ME and LT use EUR, which every view shows beside the local currency; these three are country-specific.
const LOCAL_CURRENCIES = ["CZK", "PLN", "RON"];
/** Tender tabs and the path each opens, so a click is checked to have landed (not just that `country` is still there). */
const TABS: [string, string][] = [
  ["Offers", "/offers"],
  ["Costs", "/costs"],
  ["Scenarios", "/scenarios"],
  ["Scoring", "/scoring"],
  ["Compliance", "/compliance"],
  ["Negotiation", "/negotiation"],
  ["Auction", "/auction"],
  ["Memo", "/memo"],
  ["Workspace", ""],
];

const switcher = (page: Page) => page.getByRole("navigation", { name: "Country view" });
const active = (page: Page) => switcher(page).locator('[aria-current="true"]');

/**
 * The main content without the unfiltered, labelled blocks (D41, D45: group level, whole offer, whole tender), without
 * the switch, and without the tender switcher: it names other tenders (DEMO-2027-03 is "… Slovakia and Croatia"),
 * not this tender's figures.
 */
async function filteredText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const main = document.querySelector("main")?.cloneNode(true) as HTMLElement;
    main.querySelectorAll("[data-scope], nav[aria-label=\"Country view\"], nav[aria-label=\"Tenders\"]").forEach((el) => el.remove());
    return main.innerText;
  });
}

/** Switch user; the switch returns to the same page without `?country=` (D42). */
async function actAs(page: Page, label: string): Promise<void> {
  await chooseUser(page, label);
  await page.waitForURL((url) => !url.searchParams.has("country"));
  await page.reload();
}

/** The EUR amount in a cell (first "1,234.56 EUR" in its text). */
async function eurIn(cell: ReturnType<Page["locator"]>): Promise<string> {
  const text = await cell.innerText();
  const match = /[\d,]+\.\d{2} EUR/.exec(text);
  if (!match) throw new Error(`no EUR amount in: ${text}`);
  return match[0];
}

test("the switch: codes on small screens, names on wide ones, one active, kept across every tab", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base);
  for (const code of ["All", "CZ", "SK", "PL", "RO", "HR", "ME", "LT"]) {
    await expect(switcher(page).getByText(code, { exact: true })).toBeVisible();
  }
  await expect(active(page)).toHaveCount(1);
  await expect(active(page)).toHaveAccessibleName("All countries");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await switcher(page).getByRole("link", { name: "Poland" }).click();
  await expect(page).toHaveURL(/country=PL/);
  await expect(active(page)).toHaveAccessibleName("Poland");
  await expect(active(page)).toHaveCount(1);
  for (const [tab, path] of TABS) {
    await page.getByRole("navigation", { name: "Tender" }).getByRole("link", { name: new RegExp(`^${tab}`) }).click();
    await expect(page).toHaveURL(new RegExp(`${base}${path}\\?country=PL$`));
    await expect(active(page)).toHaveAccessibleName("Poland");
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(switcher(page).getByText("Poland", { exact: true })).toBeVisible();
  await expect(switcher(page).getByText("PL", { exact: true })).toBeHidden();
});

/** Pages stream in after a loading state; read them only once it is gone. */
async function settled(page: Page): Promise<void> {
  await expect(page.getByText(/waking it can take a few seconds/)).toHaveCount(0, { timeout: 15_000 });
}

for (const view of [
  { code: "PL", name: "Poland", currency: "PLN", offer: "ombrevale" },
  { code: "RO", name: "Romania", currency: "RON", offer: "oltenvia" },
]) {
  test(`in the ${view.name} view no tab shows another country's figures outside labelled blocks`, async ({ page }) => {
    test.setTimeout(90_000);
    const others = [...COUNTRY_NAMES.filter((n) => n !== view.name), ...LOCAL_CURRENCIES.filter((c) => c !== view.currency)];
    const pages = ["", "/offers", "/costs", "/scenarios", "/scoring", "/compliance", "/negotiation", "/auction", "/memo", "?view=clarifications", `/offers/${offerId(view.offer)}`];
    // Control: the same check finds other countries in the all-countries view, so it can fail.
    await page.goto(`${base}/costs?country=all`);
    await settled(page);
    expect(await filteredText(page)).toContain("Czech Republic");
    for (const path of pages) {
      await page.goto(`${base}${path}${path.includes("?") ? "&" : "?"}country=${view.code}`);
      await expect(active(page)).toHaveAccessibleName(view.name);
      await settled(page);
      const text = await filteredText(page);
      // The memo and the e-auction are tender level as a whole; every other page shows the country itself.
      if (path !== "/memo" && path !== "/auction") expect(text, `${path || "/"} shows nothing of ${view.name}`).toMatch(new RegExp(`${view.name}|${view.currency}`));
      for (const other of others) expect(text, `${path || "/"} shows ${other}`).not.toContain(other);
      // Whatever is not filtered says what it belongs to.
      for (const [scope, label] of [
        ["group", "Group level"],
        ["offer", "Whole offer"],
        ["tender", "Whole tender"],
      ]) {
        if ((await page.locator(`[data-scope="${scope}"]`).count()) > 0) await expect(page.getByText(label).first()).toBeVisible();
      }
    }
  });
}

test("the first screen shows the four offers comparable at a glance, without a click", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${base}?country=all`);
  await settled(page);
  // The workspace matrix (DS2): one column per offer, with name, weighted score and normalised cost on the first screen.
  const matrix = page.getByRole("table", { name: "Comparison matrix" });
  const bidders = matrix.getByRole("columnheader");
  await expect(bidders).toHaveCount(5); // the row-label column and four offers
  const offers = ["Ombrevale Media Network", "Tessaride Collective", "Wrzosmark Media", "Oltenvia Media"];
  for (const [i, agency] of offers.entries()) {
    await expect(bidders.nth(i + 1).getByRole("button", { name: new RegExp(agency) })).toBeInViewport();
  }
  for (const row of ["Weighted score", "Normalised annual cost"]) {
    const cells = matrix.getByRole("row", { name: new RegExp(`^${row}`) }).getByRole("cell");
    await expect(cells).toHaveCount(4);
    for (const cell of await cells.all()) await expect(cell.getByRole("link").first()).toBeInViewport();
  }

  // The quoted pricing, side by side, is one toggle away and on the same first screen.
  await page.getByRole("navigation", { name: "Cost" }).getByRole("link", { name: "Raw quote" }).click();
  await expect(page).toHaveURL(/cost=raw/);
  const quotes = matrix.getByRole("row", { name: /^Raw quote/ }).getByRole("cell");
  for (const [i, pricing] of [
    "Commission 4.50% first tier (marginal bands) in all 7 countries",
    "Retainer, set per country in local currency (7 countries)",
    "Fixed fee 600,000.00 PLN a year",
    "Fixed fee 480,000.00 RON a year",
  ].entries()) {
    await expect(quotes.nth(i).getByText(pricing)).toBeInViewport();
  }

  // The offers tab: collapsed countries still show one line per offer; expand and collapse all.
  await page.goto(`${base}/offers?country=all`);
  await settled(page);
  const czech = page.locator("details").filter({ has: page.locator("summary", { hasText: "Pricing in Czech Republic" }) });
  await expect(czech).not.toHaveAttribute("open");
  const czechOffers = czech.getByRole("list", { name: "Offers in Czech Republic" });
  // Open fields and flags here include the offer's whole-offer ones, which apply in every country it covers.
  await expect(czechOffers).toContainText("Ombrevale Media Network · Commission 4.50% first tier (marginal bands) · 3 open fields · 2 flags");
  await expect(czechOffers).toContainText("Tessaride Collective · Retainer 230,000.00 CZK a month · 3 open fields · 2 flags");
  const sections = page.locator("#pricing-by-country > details");
  // The buttons work once the page is interactive; retry the click until it takes effect.
  await expect(async () => {
    await page.getByRole("button", { name: "Expand all" }).click();
    for (const section of await sections.all()) await expect(section).toHaveAttribute("open", "", { timeout: 500 });
  }).toPass();
  await page.getByRole("button", { name: "Collapse all" }).click();
  for (const section of await sections.all()) await expect(section).not.toHaveAttribute("open");
});

test("totals in the Polish view equal Poland's row in the all-countries view", async ({ page }) => {
  // Costs: each offer's Polish cell.
  await page.goto(`${base}/costs?country=all`);
  const allCosts = page.getByRole("table", { name: "Annual cost by country" }).getByRole("row", { name: /^Poland/ });
  const allCells = await Promise.all([0, 1, 2].map((i) => eurIn(allCosts.getByRole("cell").nth(i))));
  await page.goto(`${base}/costs?country=PL`);
  const plCosts = page.getByRole("table", { name: "Annual cost by country" }).getByRole("row", { name: /^Poland/ });
  expect(await Promise.all([0, 1, 2].map((i) => eurIn(plCosts.getByRole("cell").nth(i))))).toEqual(allCells);
  await expect(plCosts).toContainText("PLN");

  // Scenarios: each award option's Polish cell (the PL view adds the local amount and the rate).
  await page.goto(`${base}/scenarios?country=all`);
  const allScenarios = page.getByRole("table", { name: "Scenarios by country" }).getByRole("row", { name: /^Poland/ });
  const allOptions = await Promise.all([0, 1, 2].map((i) => eurIn(allScenarios.getByRole("cell").nth(i))));
  await page.goto(`${base}/scenarios?country=PL`);
  const plScenarios = page.getByRole("table", { name: "Scenarios by country" }).getByRole("row", { name: /^Poland/ });
  expect(await Promise.all([0, 1, 2].map((i) => eurIn(plScenarios.getByRole("cell").nth(i))))).toEqual(allOptions);
  await expect(plScenarios.getByRole("cell").first()).toContainText("PLN per EUR");

  // Scoring: the weighted score in Poland per offer.
  const plColumn = async (offerRows: number) => {
    const table = page.getByRole("table", { name: /Weighted score per offer and country/ });
    const rows = table.getByRole("row").filter({ has: page.getByRole("rowheader") });
    await expect(rows).toHaveCount(offerRows);
    const headers = await table.getByRole("columnheader").allInnerTexts();
    const col = headers.findIndex((h) => h.trim() === "PL");
    return Object.fromEntries(
      await Promise.all((await rows.all()).map(async (r) => [await r.getByRole("rowheader").innerText(), await r.getByRole("cell").nth(col - 1).innerText()])),
    );
  };
  await page.goto(`${base}/scoring?country=all`);
  const all = await plColumn(4);
  await page.goto(`${base}/scoring?country=PL`);
  const pl = await plColumn(3);
  expect(Object.keys(pl).sort()).toEqual(["Ombrevale Media Network", "Tessaride Collective", "Wrzosmark Media"]);
  for (const [agency, score] of Object.entries(pl)) expect(score).toBe(all[agency]);
});

test("a local user opens tenders in their country; switching user drops the choice; ?country=all shows all", async ({ page }) => {
  await page.goto(base);
  await actAs(page, "Zofia Brzezińska · Marketing Manager Poland");
  await expect(page).not.toHaveURL(/country=/);
  await expect(active(page)).toHaveAccessibleName("Poland");
  await expect(page.locator("#sidebar")).toContainText("Home country: Poland");

  await page.goto(`${base}/costs?country=all`);
  await expect(active(page)).toHaveAccessibleName("All countries");
  await page.goto(`${base}/costs?country=CZ`);
  await expect(active(page)).toHaveAccessibleName("Czech Republic");

  await actAs(page, "Petra Valentová · Group Procurement Specialist");
  await expect(page).toHaveURL(new RegExp(`${base}/costs$`));
  await expect(active(page)).toHaveAccessibleName("All countries");
});

test("all countries on the offers tab: one collapsible section per country, open where a field waits for review", async ({ page }) => {
  // Put one Polish price back to pending, as a re-extraction would.
  await onTestDatabase("update offer_fields set review_status = 'pending', reviewed_by = null, reviewed_at = null where id = $1", [
    offerFieldId(offerId("wrzosmark"), "PL", "cpm.tv"),
  ]);
  await page.goto(`${base}/offers?country=all`);
  const sections = page.locator("details").filter({ has: page.locator("summary", { hasText: /^Pricing in / }) });
  await expect(sections).toHaveCount(7);
  for (const name of ["Czech Republic", "Slovakia", "Romania", "Croatia", "Montenegro", "Lithuania"]) {
    await expect(sections.filter({ hasText: `Pricing in ${name}` })).not.toHaveAttribute("open");
  }
  const poland = sections.filter({ hasText: "Pricing in Poland" });
  await expect(poland).toHaveAttribute("open");
  await expect(poland.locator("summary")).toContainText("1 to review");
  await expect(poland.getByRole("table", { name: "Pricing in Poland" })).toBeVisible();
  await resetTestDatabase();
});
