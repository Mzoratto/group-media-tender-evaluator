import ExcelJS from "exceljs";
import { expect, test, type Page } from "@playwright/test";
import { offerId } from "../../seed/data/offers";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { resetTestDatabase } from "../support/test-db";
import { chooseUser } from "./act-as";

// DS3 (D53/D54): while blind mode is on and scores are open, a quality scorer sees no agency name anywhere on the
// tender: page text, titles, links and attributes, the data sent to the browser (the raw HTML carries the RSC payload),
// the audit log and the exports. Procurement and Legal keep the names; locking the scores returns them to everyone.
test.beforeAll(resetTestDatabase);

const base = `/tenders/${MAIN_TENDER_ID}`;
const AGENCIES = ["ombrevale", "tessaride", "wrzosmark", "oltenvia"];
/** The full names and every distinctive word of them; case does not matter. */
const NAME_WORDS = ["ombrevale media network", "tessaride collective", "wrzosmark media", "oltenvia media", "ombrevale", "tessaride", "collective", "wrzosmark", "oltenvia"];

const PETRA = "Petra Valentová · Group Procurement Specialist";
const TOMASZ = "Tomasz Zieliński · Head of Media";
const LAURA = "Laura Kazlauskienė · Legal & Compliance Counsel";

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Prague" });
const PAGES = [
  base,
  `${base}?view=clarifications`,
  `${base}/offers`,
  `${base}/offers/new`,
  ...AGENCIES.map((a) => `${base}/offers/${offerId(a)}`),
  `${base}/costs`,
  `${base}/scenarios`,
  `${base}/scoring`,
  `${base}/compliance`,
  `${base}/negotiation`,
  `${base}/auction`,
  `${base}/memo`,
  `${base}/brief`,
  `${base}/setup`,
  "/audit",
  `/audit?tender=${MAIN_TENDER_ID}`,
  "/",
  "/reports",
  "/benchmarks",
  "/agencies",
];

const namesIn = (text: string) => NAME_WORDS.filter((w) => text.toLowerCase().includes(w));

/** The page as the server sends it: visible text, title, links, attributes and the RSC payload. */
async function rawHtml(page: Page, path: string): Promise<string> {
  const res = await page.request.get(path);
  expect(res.status(), path).toBe(200);
  return res.text();
}

async function xlsxText(page: Page): Promise<string> {
  const res = await page.request.get(`/api/export/report.xlsx?period=${today().slice(0, 7)}&country=all`);
  expect(res.status()).toBe(200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await res.body()) as unknown as ArrayBuffer);
  const cells: string[] = [];
  wb.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => cells.push(String(cell.text ?? "")))));
  return cells.join("\n");
}

test("a quality scorer sees no agency name on a blind tender until the scores are locked; procurement and Legal see names", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/tenders");
  await chooseUser(page, PETRA);

  // A confirmed revised figure puts Ombrevale's name in the report, so the export check below can fail.
  await page.goto(`${base}/negotiation`);
  const tv = page
    .getByRole("region", { name: "Ombrevale Media Network" })
    .getByRole("list", { name: "Revised figures from Ombrevale Media Network" })
    .getByRole("listitem")
    .filter({ hasText: "CPM: TV · Czech Republic" });
  await tv.getByRole("button", { name: "Confirm" }).click();
  await expect(tv.getByText(/^Confirmed by Petra Valentová/)).toBeVisible();

  // Procurement turns blind scoring on (audited) and keeps the names, with the banner.
  await page.goto(`${base}/scoring`);
  await page.getByRole("button", { name: "Turn blind scoring on" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Blind scoring on, as Petra Valentová." })).toBeVisible();
  await page.goto(`${base}/offers`);
  await expect(page.getByRole("note", { name: "Blind scoring" })).toContainText("A bidder that offers for a single country may still be recognised from its country.");
  // Procurement cannot score a quality criterion while blind: the control is disabled and says why; commercial stays open.
  await page.goto(`${base}/scoring`);
  const barred = page.getByRole("row", { name: /^Strategic & media approach/ }).getByRole("button", { name: "Add your score" }).first();
  await expect(barred).toBeDisabled();
  await expect(barred).toHaveAccessibleDescription(/quality criteria are scored by the blinded scorers/);
  await expect(page.getByRole("row", { name: /^Commercial terms/ }).getByText(/^Your score: \d \(change\)$/).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Scored before blinding" })).toContainText("None: every quality score came from a blinded scorer.");
  // Controls: the same checks find the names for procurement, so they can fail.
  expect(namesIn(await rawHtml(page, `${base}/offers`))).toContain("ombrevale media network");
  expect(namesIn(await xlsxText(page))).toContain("ombrevale media network");

  // A media scorer: no name anywhere, in any page or the export.
  await chooseUser(page, TOMASZ);
  for (const path of PAGES) expect(namesIn(await rawHtml(page, path)), `${path} names an agency`).toEqual([]);
  expect(namesIn(await xlsxText(page)), "the report export names an agency").toEqual([]);

  await page.goto(`${base}/offers`);
  await expect(page.getByRole("note", { name: "Blind scoring" })).toContainText("You see the bidders as Bidder A, Bidder B");
  await expect(page.getByRole("main")).toContainText("Bidder A");
  // No offer document: no document panel on the offer page.
  await page.goto(`${base}/offers/${offerId("ombrevale")}`);
  await expect(page.getByRole("heading", { name: /^Document:/ })).toHaveCount(0);

  // Legal keeps the names.
  await chooseUser(page, LAURA);
  expect(namesIn(await rawHtml(page, `${base}/offers`))).toContain("ombrevale media network");

  // Procurement locks the scores: names return to the scorer (D54).
  await chooseUser(page, PETRA);
  await page.goto(`${base}/scoring`);
  await page.getByRole("button", { name: "Lock scores" }).click();
  // The controls switch to the locked state (the lock button gives way to the unlock form).
  await expect(page.getByRole("main")).toContainText("Locked by Petra Valentová on");
  // Locked scores freeze the criteria and weights: the Setup tab says why and points to unlock.
  await page.goto(`${base}/setup`);
  const criteriaNote = page.getByRole("note").filter({ hasText: "criteria and weights cannot change" });
  await expect(criteriaNote.getByRole("link", { name: "Unlock the scores on the Scoring tab" })).toHaveAttribute("href", `${base}/scoring#controls-heading`);
  await expect(page.getByRole("list", { name: "Evaluation criteria (locked)" })).toContainText("Commercial terms");
  await expect(page.getByRole("button", { name: "Add a criterion" })).toHaveCount(0);
  await chooseUser(page, TOMASZ);
  expect(namesIn(await rawHtml(page, `${base}/offers`))).toContain("ombrevale media network");
  await page.goto(`${base}/scoring`);
  await expect(page.getByRole("main")).toContainText("Scores are locked: no changes until procurement unlocks them.");
  await chooseUser(page, PETRA);
});

test("unlocking needs a reason and is audited", async ({ page }) => {
  await page.goto("/tenders");
  await chooseUser(page, PETRA);
  await page.goto(`${base}/scoring`);
  // The previous test left the scores locked.
  const form = page.getByRole("form", { name: "Unlock quality scores" });
  await form.getByRole("button", { name: "Unlock scores" }).click();
  await expect(form).toContainText("Give the reason for unlocking in 10 to 1000 characters.");
  await form.getByLabel("Reason for unlocking (required, kept in the audit log)").fill("One scorer had not finished; reopening for two days.");
  await form.getByRole("button", { name: "Unlock scores" }).click();
  await expect(page.getByRole("main")).toContainText("Scorers can add and change scores.");
  await page.goto(`/audit?tender=${MAIN_TENDER_ID}`);
  await expect(page.getByRole("main")).toContainText("One scorer had not finished; reopening for two days.");
  // Unlocking reopens the criteria and weights on the Setup tab.
  await page.goto(`${base}/setup`);
  await expect(page.getByRole("list", { name: "Evaluation criteria (locked)" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add a criterion" })).toBeVisible();
});
