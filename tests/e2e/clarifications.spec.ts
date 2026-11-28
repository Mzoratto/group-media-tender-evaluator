import { expect, test, type Page } from "@playwright/test";
import { offerFieldId, offerId } from "../../seed/data/offers";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { resetTestDatabase } from "../support/test-db";
import { chooseUser } from "./act-as";

// Clarifications log (slice 12) in the workspace's clarifications view. Starts from the seeded state: C-01 answered
// to every bidder, C-02 a request to Tessaride about its payment terms, C-03 a legal question waiting for Legal.

test.beforeAll(resetTestDatabase);

const logUrl = `/tenders/${MAIN_TENDER_ID}?view=clarifications&country=all`;
const log = (page: Page) => page.getByRole("region", { name: /Clarifications log/ });
const entry = (page: Page, ref: string) => log(page).getByRole("article", { name: ref });

test("the log shows the three seeded entries with their kind, topic, state and recipients", async ({ page }) => {
  await page.goto("/tenders");
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
  await page.goto(logUrl);
  await expect(page.getByRole("navigation", { name: "Show" }).getByRole("link", { name: "Clarifications log (2 open)" })).toHaveAttribute("aria-current", "true");
  await expect(log(page).getByRole("heading", { level: 3 })).toHaveText(["C-01", "C-02", "C-03"]);

  const c1 = entry(page, "C-01");
  for (const pill of ["Bidder question", "Commercial", "Answered"]) await expect(c1.getByText(pill, { exact: true })).toBeVisible();
  await expect(c1).toContainText(/Answered by Petra Valentová on \d{1,2} \w{3} \d{4}\./);
  await expect(c1).toContainText(/Sent to all 4 bidders on \d{1,2} \w{3} \d{4}\./);

  const c2 = entry(page, "C-02");
  for (const pill of ["Request to a bidder", "Awaiting reply"]) await expect(c2.getByText(pill, { exact: true })).toBeVisible();
  await expect(c2).toContainText("Tessaride Collective · Payment terms (group level)");
  await expect(c2).toContainText(/Sent to Tessaride Collective only on \d{1,2} \w{3} \d{4}\./);

  const c3 = entry(page, "C-03");
  for (const pill of ["Legal", "Awaiting answer", "Needs Legal review"]) await expect(c3.getByText(pill, { exact: true })).toBeVisible();
  await expect(c3).toContainText("Not sent yet: the answer goes to every bidder at the same time.");
});

test("answering a bidder question sends it to all four bidders; a figure of another bidder is refused", async ({ page }) => {
  await page.goto("/tenders");
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
  await page.goto(logUrl);

  await log(page).getByText("Add a bidder question").click();
  const add = page.getByRole("form", { name: "Add a bidder question" });
  await add.getByLabel("Topic").selectOption({ label: "Technical" });
  await add.getByLabel("Question").fill("Which ad-verification vendors are acceptable?");
  await add.getByRole("button", { name: "Add the question" }).click();
  await expect(add.getByRole("status")).toContainText("Question logged as Petra Valentová.");
  const c4 = entry(page, "C-04");
  await expect(c4.getByText("Awaiting answer", { exact: true })).toBeVisible();

  await c4.getByText("Record the answer").click();
  const answer = page.getByRole("form", { name: "Answer: C-04" });
  // 230000 is Tessaride's monthly retainer in Czechia: an answer to every bidder may not hold it.
  await answer.getByLabel("Answer", { exact: true }).fill("Any vendor is fine within 230000 CZK a month.");
  await answer.getByRole("button", { name: "Send to all 4 bidders" }).click();
  await expect(answer).toContainText("“230000” is a figure from Tessaride Collective's offer");
  await expect(c4.getByText("Awaiting answer", { exact: true })).toBeVisible();

  await answer.getByLabel("Answer", { exact: true }).fill("Any accredited verification vendor is acceptable. Name it in the offer.");
  await answer.getByRole("button", { name: "Send to all 4 bidders" }).click();
  await expect(c4).toContainText(/Sent to all 4 bidders on \d{1,2} \w{3} \d{4}\./);
  await expect(c4.getByText("Answered", { exact: true })).toBeVisible();
  await expect(c4).toContainText(/Answered by Petra Valentová on/);
});

test("a legal question's answer form is disabled for a non-Legal user, with the reason", async ({ page }) => {
  await page.goto("/tenders");
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
  await page.goto(logUrl);
  const c3 = entry(page, "C-03");
  await c3.getByText("Record the answer").click();
  const form = page.getByRole("form", { name: "Answer: C-03" });
  await expect(form).toContainText("Only the Legal role (Laura Kazlauskienė) records the answer to a legal question.");
  await expect(form).toContainText("The app states no law.");
  await expect(form.getByLabel("Answer", { exact: true })).toBeDisabled();
  await expect(form.getByRole("button", { name: "Send to all 4 bidders" })).toBeDisabled();

  await chooseUser(page, "Laura Kazlauskienė · Legal & Compliance Counsel");
  await page.goto(logUrl);
  const legalForm = page.getByRole("form", { name: "Answer: C-03" });
  await expect(legalForm.getByLabel("Answer", { exact: true })).toBeEnabled();
});

test("a not-stated field becomes a prefilled request; the memo's open question links to it", async ({ page }) => {
  await page.goto("/tenders");
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
  const tessaride = offerId("tessaride");
  await page.goto(`/tenders/${MAIN_TENDER_ID}/offers/${tessaride}?show=all&field=${offerFieldId(tessaride, null, "payment_days")}&country=all`);
  await page.getByRole("link", { name: "Ask Tessaride Collective to state it (clarification)" }).click();
  await expect(page).toHaveURL(/view=clarifications.*ask=/);
  const form = page.getByRole("form", { name: "Ask a bidder" });
  await expect(form.getByLabel("Question")).toHaveValue("Please state your payment terms for your offer as a whole.");
  await expect(form).toContainText("About: Payment terms (group level), not stated in the offer.");
  await expect(log(page)).toContainText("Already asked in C-02, still awaiting the reply.");

  await page.goto(`/tenders/${MAIN_TENDER_ID}/memo`);
  const memo = page.getByRole("article", { name: "Decision memo" });
  await memo.getByRole("listitem").filter({ hasText: "Tessaride Collective: Payment terms: not stated in the offer." }).getByRole("link", { name: "Clarification C-02" }).click();
  await expect(page).toHaveURL(/view=clarifications/);
  await expect(entry(page, "C-02")).toBeVisible();
});
