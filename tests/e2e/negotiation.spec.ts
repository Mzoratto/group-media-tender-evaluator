import { expect, test } from "@playwright/test";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { resetTestDatabase } from "../support/test-db";
import { chooseUser } from "./act-as";

// Negotiation (slice 12): Ombrevale's pending TV CPM with its preview, confirmed by a person, then the saving against
// its own first offer; a round request with another bidder's figure is refused with the blocked part named.

test.beforeAll(resetTestDatabase);

const base = `/tenders/${MAIN_TENDER_ID}`;

test("a pending revised figure: preview, confirm, saving against the first offer", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(base);
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
  await page.getByRole("navigation", { name: "Tender" }).getByRole("link", { name: "Negotiation" }).click();
  await expect(page.getByRole("heading", { name: "Negotiation rounds and revised figures" })).toBeVisible();

  const ombrevale = page.getByRole("region", { name: "Ombrevale Media Network" });
  await expect(ombrevale.getByRole("list", { name: "Rounds with Ombrevale Media Network" })).toContainText(/Round 1\s*requested on .+ by Petra Valentová/);
  const tv = ombrevale.getByRole("list", { name: "Revised figures from Ombrevale Media Network" }).getByRole("listitem").filter({ hasText: "CPM: TV · Czech Republic" });
  await expect(tv).toContainText("90.00 CZK → 84.50 CZK");
  await expect(tv).toContainText("Document: Revised offer, round 1, p. 1");
  await expect(tv.getByText("Pending confirmation", { exact: true })).toBeVisible();
  await expect(ombrevale).toContainText("No confirmed revisions yet: the current offer is the first offer, total 10,379,460.39 EUR.");

  // The preview changes no total.
  const preview = ombrevale.getByText(/^If confirmed: total [\d,]+\.\d{2} EUR, saving [\d,]+\.\d{2} EUR \(\d+\.\d{2}%\) against the first offer\.$/);
  await expect(preview).toBeVisible();
  await expect(ombrevale).toContainText("It changes no total until a person confirms.");
  const previewTotal = /total ([\d,]+\.\d{2} EUR)/.exec((await preview.textContent()) ?? "")?.[1];
  expect(previewTotal).toBeTruthy();

  await tv.getByRole("button", { name: "Confirm" }).click();
  await expect(tv.getByText(/^Confirmed by Petra Valentová on \d{1,2} \w{3,4} \d{4}$/)).toBeVisible();
  await expect(ombrevale.getByText(/^Saving [\d,]+\.\d{2} EUR \(\d+\.\d{2}%\)$/)).toBeVisible();
  await expect(ombrevale).toContainText(`Saving = first offer 10,379,460.39 EUR − current ${previewTotal}`);
  await expect(ombrevale.getByText(/^If confirmed:/)).toHaveCount(0);

  // The field now reads as corrected with the round as its reason; the audit log has the change.
  await page.goto("/audit?entity=negotiation_revision");
  await expect(page.getByRole("table", { name: "Recorded changes" })).toContainText("confirmed");
});

test("a round request with another bidder's figure is refused, naming the blocked part", async ({ page }) => {
  // Switch user first, then open the page: the switch refreshes the page it was made on, which would close the form.
  await page.goto(base);
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
  await page.goto(`${base}/negotiation`);
  const tessaride = page.getByRole("region", { name: "Tessaride Collective" });
  await expect(tessaride.getByText("Awaiting reply", { exact: true })).toBeVisible();

  await tessaride.locator("summary", { hasText: "Open round 2" }).click();
  const form = page.getByRole("form", { name: "Open round 2 with Tessaride Collective" });
  await form.getByLabel("What you asked Tessaride Collective").fill("Another agency quotes a commission of 4.5% in this tender. Could you match that?");
  await form.getByRole("button", { name: "Open round 2" }).click();
  const alert = form.getByRole("alert");
  await expect(alert).toContainText("Not saved. Remove these parts first:");
  await expect(alert).toContainText(/“4\.5%?” is a figure from Ombrevale Media Network's offer/);
  // Nothing was saved: still one round.
  await expect(tessaride.getByRole("list", { name: "Rounds with Tessaride Collective" }).getByRole("listitem")).toHaveCount(1);
});
