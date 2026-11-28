import { expect, test, type Page } from "@playwright/test";
import { resetTestDatabase } from "../support/test-db";
import { chooseUser } from "./act-as";
import { expectPrintedMemo } from "./printed-memo";

// Four eyes (D38): whoever made the procurement proposal cannot approve it. Starts from the seeded state
// (no proposal, no approval); Martin makes the proposal himself, so only Ana can approve.
test.beforeAll(resetTestDatabase);

async function actAs(page: Page, label: string): Promise<void> {
  await chooseUser(page, label);
  await page.reload();
}

test("the proposer cannot approve; another approver can, and the memo names both", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/tenders");
  await page.getByRole("link", { name: /group media buying for a multi-market brand campaign/ }).click();

  // The seeded state has one pending score suggestion, which blocks every approval: resolve it first.
  await page.getByRole("link", { name: "Scoring", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Weighted score by country" })).toBeVisible();
  await actAs(page, "Ana Popescu · Group Marketing Director");
  await page.getByRole("navigation", { name: "Country view" }).getByRole("link", { name: "Czech Republic" }).click();
  await expect(page.getByRole("heading", { name: "Scores in Czech Republic" })).toBeVisible();
  const tessarideStrategy = page.getByRole("row", { name: /^Strategic & media approach/ }).getByRole("cell").nth(1);
  // The validation message proves the form is live (hydrated) before the real submit.
  await tessarideStrategy.getByRole("button", { name: "Accept 4" }).click();
  await expect(tessarideStrategy).toContainText("Write a comment of 10 to 1000 characters.");
  await tessarideStrategy.getByLabel("Your comment (required to accept or change)").fill("Agree: the hub model fits the brief.");
  await tessarideStrategy.getByRole("button", { name: "Accept 4" }).click();
  await expect(tessarideStrategy).toContainText("Suggestion 4 → accepted 4 by Ana Popescu");

  await page.getByRole("link", { name: "Memo", exact: true }).click();
  const memo = page.getByRole("article", { name: "Decision memo" });
  await expect(memo).toBeVisible();

  await actAs(page, "Martin Krejčí · Group Procurement Lead");
  // DS3 (D54): a proposal needs locked quality scores; the memo links to the Scoring tab to lock them.
  await memo.getByRole("region", { name: "Procurement proposal" }).getByRole("link", { name: "Lock them on the Scoring tab" }).click();
  await page.getByRole("button", { name: "Lock scores" }).click();
  await expect(page.getByRole("main")).toContainText("Locked by Martin Krejčí on");
  await page.getByRole("link", { name: "Memo", exact: true }).click();
  const proposal = memo.getByRole("region", { name: "Procurement proposal" });
  await expect(proposal).toContainText("No procurement proposal yet.");
  // With no proposal yet, the form is open.
  await proposal.getByLabel("Proposed option").selectOption({ label: "Best mix (4 agencies)" });
  // Long reasons: on paper they stop at about two lines so the memo keeps to one page.
  const reasons = `Lowest cost at every scenario. ${"Coordination of four agencies is covered by the group media team and the coordination cost. ".repeat(12)}`;
  await proposal.getByLabel("Reasons (required)").fill(reasons);
  await proposal.getByRole("button", { name: "Save proposal" }).click();
  await expect(proposal).toContainText("Best mix (4 agencies), proposed by Martin Krejčí");

  await expect(memo).toContainText("Martin Krejčí made the procurement proposal, so another approver must approve (four-eyes rule): Ana Popescu.");
  await expect(memo.getByRole("button", { name: "Approve as Martin Krejčí" })).toBeDisabled();

  await actAs(page, "Ana Popescu · Group Marketing Director");
  await memo.getByLabel("Option to approve").selectOption({ label: "Best mix (4 agencies)" });
  await memo.getByLabel("Reason for the decision (required)").fill("Checked the trade-off and the open flags; agreed.");
  await memo.getByRole("button", { name: "Approve as Ana Popescu" }).click();
  await expect(memo.getByText(/^Approved: Best mix \(4 agencies\), by Ana Popescu on /).first()).toBeVisible();
  await expect(memo).toContainText("Proposed by Martin Krejčí, approved by Ana Popescu.");

  await page.setViewportSize({ width: 703, height: 1000 });
  await page.emulateMedia({ media: "print" });
  await expect(memo.getByText(/… \(full reasons in the app\)$/)).toBeVisible();
  await expectPrintedMemo(page);
});
