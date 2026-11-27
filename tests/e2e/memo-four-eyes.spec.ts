import { expect, test, type Page } from "@playwright/test";
import { expectPrintedMemo } from "./printed-memo";

// Four eyes (D38): whoever made the procurement proposal cannot approve it. Runs after the demo path,
// which leaves a proposal by Petra and an approval by Martin; here Martin makes a new proposal himself.

async function actAs(page: Page, label: string): Promise<void> {
  await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.getByLabel("Acting as").selectOption({ label })]);
  await page.reload();
}

test("the proposer cannot approve; another approver can, and the memo names both", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/tenders");
  await page.getByRole("link", { name: /group media buying for a multi-market brand campaign/ }).click();
  await page.getByRole("link", { name: "Memo", exact: true }).click();
  const memo = page.getByRole("article", { name: "Decision memo" });
  await expect(memo).toBeVisible();

  await actAs(page, "Martin Krejčí · Group Procurement Lead");
  const proposal = memo.getByRole("region", { name: "Procurement proposal" });
  await proposal.getByText(/^(Change the proposal|Enter a proposal)$/).click();
  await proposal.getByLabel("Proposed option").selectOption({ label: "Best mix (4 agencies)" });
  // Long reasons: on paper they stop at about two lines so the memo keeps to one page.
  const reasons = `Lowest cost at every scenario. ${"Coordination of four agencies is covered by the group media team and the coordination cost. ".repeat(12)}`;
  await proposal.getByLabel("Reasons (required)").fill(reasons);
  await proposal.getByRole("button", { name: /Update proposal|Save proposal/ }).click();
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
