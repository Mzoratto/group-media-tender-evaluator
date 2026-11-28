import { expect, test } from "@playwright/test";
import { offerFieldId, offerId } from "../../seed/data/offers";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { resetTestDatabase } from "../support/test-db";
import { chooseUser } from "./act-as";

// After PR #20: a non-procurement user sees a cost figure, its source and disabled controls with the reason, and can
// comment for procurement; the pending revised TV CPM cannot be confirmed by that user either.

test.beforeAll(resetTestDatabase);

const base = `/tenders/${MAIN_TENDER_ID}`;
const ombrevale = offerId("ombrevale");

test("a non-procurement user sees a cost figure's controls disabled with the reason, and comments for procurement", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(base);
  await chooseUser(page, "Ana Popescu · Group Marketing Director");
  await page.goto(`${base}/offers/${ombrevale}?field=${offerFieldId(ombrevale, "CZ", "cpm.tv")}&show=all`);
  await expect(page.getByRole("heading", { level: 2, name: /CPM: TV/ })).toBeVisible();

  await page.locator("summary", { hasText: "Correct this value" }).click();
  await expect(page.getByText(/Only the procurement role confirms or corrects figures that feed the cost model/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Save correction" })).toBeDisabled();

  const comment = page.getByRole("form", { name: "Comment for procurement" });
  await comment.getByLabel("Comment for procurement").fill("The TV CPM looks low against the rate card on page 2.");
  await comment.getByRole("button", { name: "Add comment" }).click();
  await expect(page.getByRole("region", { name: /Comments for procurement/ }).getByText("The TV CPM looks low against the rate card on page 2.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Comments for procurement (1)" })).toBeVisible();

  // The pending revised TV CPM on the Negotiation page: Confirm disabled with the reason and a way to comment.
  await page.goto(`${base}/negotiation`);
  const confirm = page.getByRole("form", { name: /^Confirm CPM: TV/ });
  await expect(confirm.getByRole("button", { name: "Confirm" })).toBeDisabled();
  await expect(confirm).toContainText("Only the procurement role");
  await expect(confirm.getByRole("link", { name: "Comment for procurement" })).toHaveAttribute("href", /#comments$/);
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
});
