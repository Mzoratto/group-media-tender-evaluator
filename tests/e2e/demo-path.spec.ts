import { expect, test } from "@playwright/test";
import { SEED_USERS } from "../../seed/data/users";
import { resetTestDatabase } from "../support/test-db";
import { chooseUser } from "./act-as";
import { expectPrintedMemo } from "./printed-memo";

test.beforeAll(resetTestDatabase);

const martinId = SEED_USERS.find((u) => u.key === "martin")?.id ?? "";

// The three-minute demo path. Each slice extends this walk; it must pass with no API key.

test("demo path: seeded tender, four offers, cost normalisation", async ({ page }) => {
  // One test walks the whole demo: about 160 browser actions, each waiting on the server and Neon. Measured
  // 31–37 s (offer review 11.6 s, memo 7.6 s, the rest 1.7–4.3 s per step), past Playwright's 30 s default.
  // 60 s is about twice that, so a real slowdown still fails.
  test.setTimeout(60_000);
  // Step 0 (slice 11): the start page is the dashboard. Step 1: open the seeded tender and see four offers side by
  // side; Active tenders opens the first one (D48).
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Active tenders/ }).click();
  await expect(page).toHaveURL(/\/tenders\/[0-9a-f-]+$/);
  await expect(page.getByText("Demo · fictional data").filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/Offline/).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Tenders" }).getByRole("link", { name: /group media buying for a multi-market brand campaign/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The workspace (DS2): the offers received side by side, one column each.
  const offers = page.getByRole("region", { name: "Offers received" });
  for (const agency of ["Ombrevale Media Network", "Tessaride Collective", "Wrzosmark Media", "Oltenvia Media"]) {
    await expect(offers.getByRole("columnheader").getByRole("button", { name: new RegExp(agency) })).toBeVisible();
  }
  await expect(offers.getByRole("columnheader")).toHaveCount(5);

  // Step 2: offer comparison on the seeded documents, every value with its quote; review one field.
  await page.getByRole("link", { name: "Offers", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Offers and extraction review" })).toBeVisible();
  // The offer cards (the country sections below also list each offer on a line of its own).
  const offerCards = page.getByRole("region", { name: "Offers and extraction review" });
  // Proposed team and assumptions wait for a person (D8), and the exclusions, which the recording of 2026-11-28 gives
  // as one sentence instead of three items. The rate card differs only in the case of role names: confirmed (D30).
  await expect(offerCards.getByRole("listitem").filter({ hasText: /^Ombrevale Media Network/ })).toContainText("3 of 52 fields need review");
  const terms = page.getByRole("table", { name: "Terms stated once per offer" });
  const rebates = terms.getByRole("row", { name: /^Rebates/ });
  await expect(rebates.getByRole("cell").first()).toContainText("Retained by the agency");
  await expect(rebates.getByRole("cell").first()).toContainText("Volume-related incentives received from media owners are retained by the Agency");
  await expect(rebates.getByRole("cell").first()).toContainText("p. 4");
  await expect(rebates.getByRole("cell").first()).toContainText("Retained rebates");
  const payment = terms.getByRole("row", { name: /^Payment terms/ });
  await expect(payment.getByRole("cell").nth(1)).toContainText("not stated");
  await expect(payment.getByRole("cell").nth(1)).toContainText("Not stated in the offer");

  await page.getByRole("link", { name: "Review fields of Ombrevale Media Network" }).click();
  await expect(page.getByRole("heading", { name: "Proposed team", level: 2 })).toBeVisible();
  await expect(page.locator("mark")).toContainText("Proposed team: a group account director in Prague");
  await page.getByRole("button", { name: "Confirm as extracted" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Confirmed: Proposed team" })).toContainText("Next: Assumptions.");
  await expect(page.getByText("2 of 52 fields need review")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Assumptions", level: 2 })).toBeVisible();

  await page.goto("/audit");
  await expect(page.getByRole("row", { name: /Offer field · Ombrevale Media Network · Proposed team/ }).first()).toContainText("confirmed");

  // Contract flags with their quotes: Petra sends the retained rebate to Legal, Laura marks it reviewed.
  await page.goto("/tenders");
  await page.getByRole("link", { name: /group media buying for a multi-market brand campaign/ }).click();
  await page.getByRole("link", { name: "Compliance", exact: true }).click();
  // The rule flag (exact region: the page also lists the flags model's suggestions, as "Suggestion: …").
  const rebateFlag = page
    .getByRole("region", { name: "Ombrevale Media Network", exact: true })
    .getByRole("listitem")
    .filter({ hasText: "Retained rebates" })
    .filter({ hasNotText: "Suggestion:" });
  await expect(rebateFlag).toContainText("Volume-related incentives received from media owners are retained by the Agency");
  await expect(rebateFlag.getByRole("button", { name: "Reviewed by Legal" })).toBeDisabled();
  await rebateFlag.getByRole("textbox").fill("Clause 7.4 keeps all rebates");
  await rebateFlag.getByRole("button", { name: "Needs Legal review", exact: true }).click();
  await expect(rebateFlag).toContainText("Needs Legal review · Petra Valentová");
  await expect(page.getByRole("region", { name: "Tessaride Collective", exact: true })).toContainText("Notice period longer than requested");

  await chooseUser(page, "Laura Kazlauskienė · Legal & Compliance Counsel");
  await page.reload();
  await rebateFlag.getByRole("button", { name: "Reviewed by Legal" }).click();
  await expect(rebateFlag).toContainText("Reviewed by Legal · Laura Kazlauskienė");

  // The planted sample: a paraphrased quote is "not found" and cannot be confirmed as extracted.
  await page.goto("/tenders");
  await page.getByRole("link", { name: "Sample: planted test cases" }).click();
  // /tenders lands on the main tender, whose own Offers tab is on screen: wait for the sample before using its tabs.
  await expect(page.getByRole("heading", { level: 1, name: "Sample: planted test cases" })).toBeVisible();
  await page.getByRole("link", { name: "Offers", exact: true }).click();
  await page.getByRole("link", { name: /Review fields of Sample agency/ }).click();
  await page.getByRole("navigation", { name: "Fields" }).getByRole("link", { name: /Proposed team/ }).click();
  await expect(page.getByText("Quote not found in document").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm as extracted" })).toBeDisabled();

  await page.goto("/tenders");
  await page.getByRole("link", { name: /group media buying for a multi-market brand campaign/ }).click();

  // Step 3: cost normalisation with formula, rate and scenario switch.
  await page.getByRole("link", { name: "Costs", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Cost normalisation" })).toBeVisible();
  const totals = page.getByRole("table", { name: "Annual cost by country" });
  await expect(totals.getByRole("columnheader", { name: /Ombrevale Media Network.*\(EUR\)/ })).toBeVisible();
  await expect(totals.getByText("55,995,000.00 CZK / 25.00 CZK per EUR").first()).toBeVisible();

  // The retained-rebate flag shows once, in Ombrevale's column header, not in every country cell.
  await expect(totals.getByText(/Retained rebates: not subtracted/)).toHaveCount(1);
  await expect(totals.getByRole("columnheader", { name: /Ombrevale.*Retained rebates/ })).toBeVisible();

  // Summary strip above the table. At the seeded 1% near-tie tolerance the two networks (0.52% apart)
  // are effectively equal, so no single network is named cheapest (D24).
  const summary = page.getByRole("region", { name: "Group totals" });
  await expect(summary).toContainText("Expected scenario");
  await expect(summary.getByRole("listitem").filter({ hasText: /^Tessaride Collective/ })).toContainText(
    "Effectively equal (difference 0.52% of the cheapest single network)",
  );
  await expect(summary).not.toContainText("Cheapest group-wide network");

  // The best-mix card sits in the same strip, with its saving against the cheapest network.
  await expect(summary.getByRole("listitem").filter({ hasText: /^Best mix/ })).toContainText(
    "518,662.86 EUR (5.02%) below the cheapest single network (Tessaride Collective alone)",
  );

  // Channel split drawn per country.
  await expect(page.getByRole("img", { name: /Czech Republic channel split: TV 40\.0%/ })).toBeVisible();

  const groupRow = totals.getByRole("row", { name: /Group total/ });
  const expectedTotal = await groupRow.textContent();

  await page.getByRole("link", { name: /Low/ }).click();
  await expect(page).toHaveURL(/scenario=low/);
  await expect(page.getByRole("link", { name: /Low/ })).toHaveAttribute("aria-current", "page");
  await expect(groupRow).not.toHaveText(expectedTotal ?? "");
  // Low scenario: the networks are 0.08% apart, the D24 test case.
  await expect(summary).toContainText("Low scenario");
  await expect(summary.getByRole("listitem").filter({ hasText: /^Ombrevale Media Network/ })).toContainText(
    "Effectively equal (difference 0.08% of the cheapest single network)",
  );
  await expect(summary.getByRole("listitem").filter({ hasText: /^Ombrevale Media Network/ })).toContainText(
    "6,465.03 EUR difference",
  );

  await page.getByRole("link", { name: /High/ }).click();
  await expect(page).toHaveURL(/scenario=high/);
  await expect(page.getByText("Demo · fictional data").filter({ visible: true })).toBeVisible();

  // Step 4: award scenarios. Each group-wide network alone versus the best mix.
  await page.getByRole("link", { name: "Scenarios", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Award scenarios" })).toBeVisible();
  await page.getByRole("link", { name: "Expected", exact: true }).click();
  await expect(page.getByText("The best mix is chosen on cost only.")).toBeVisible();
  await expect(page.getByText("The coordination cost changes the best-mix total only, not the score.")).toBeVisible();
  const scenarioCards = page.getByRole("region", { name: "Scenario totals" });
  await expect(scenarioCards.getByRole("listitem").filter({ hasText: /^Ombrevale Media Network alone/ })).toContainText(
    "10,379,460.39 EUR",
  );
  await expect(scenarioCards.getByRole("listitem").filter({ hasText: /^Tessaride Collective alone/ })).toContainText(
    "10,325,891.68 EUR",
  );
  const bestMix = scenarioCards.getByRole("listitem").filter({ hasText: /^Best mix \(4 agencies\)/ });
  await expect(bestMix).toContainText("9,807,228.82 EUR");
  await expect(bestMix).toContainText("518,662.86 EUR (5.02%) below the cheapest single network (Tessaride Collective alone)");

  // The person acting is chosen in the user menu; edits are recorded under that name.
  await chooseUser(page, "Martin Krejčí · Group Procurement Lead");
  // The choice is kept in a cookie: it survives a reload.
  await page.reload();
  await expect(page.getByLabel("Acting as")).toHaveValue(martinId);

  await page.getByLabel("Coordination cost per additional agency (EUR)").fill("10000");
  await page.getByRole("button", { name: "Save coordination cost" }).click();
  // Three additional agencies × 10,000 EUR, added to the best-mix total only.
  await expect(bestMix).toContainText("9,837,228.82 EUR");
  await expect(scenarioCards.getByRole("listitem").filter({ hasText: /^Tessaride Collective alone/ })).toContainText(
    "10,325,891.68 EUR",
  );

  // Lowering the tolerance to 0.5% names Tessaride as the cheaper network in the expected scenario.
  await page.getByLabel("Near-tie tolerance (%)").fill("0.5");
  await page.getByRole("button", { name: "Save tolerance" }).click();
  const tessarideCard = scenarioCards.getByRole("listitem").filter({ hasText: /^Tessaride Collective alone/ });
  await expect(tessarideCard).toContainText("Cheapest group-wide network");
  await expect(tessarideCard).toContainText("Ombrevale Media Network alone is 53,568.71 EUR (0.52%) above the cheapest single network");

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Audit log/ }).click();
  const auditRow = page.getByRole("row").filter({ hasText: "Coordination cost per additional agency (EUR)" }).first();
  await expect(auditRow).toContainText("Martin Krejčí");
  await expect(auditRow).toContainText("0.00");
  await expect(auditRow).toContainText("10000.00");
  const toleranceRow = page.getByRole("row").filter({ hasText: "Near-tie tolerance (%)" }).first();
  await expect(toleranceRow).toContainText("1.00");
  await expect(toleranceRow).toContainText("0.50");

  // Step 5: scoring. The pending suggestion does not count until a person resolves it, with a comment.
  await page.goto("/tenders");
  await page.getByRole("link", { name: /group media buying for a multi-market brand campaign/ }).click();
  await page.getByRole("link", { name: "Scoring", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Weighted score by country" })).toBeVisible();
  await chooseUser(page, "Ana Popescu · Group Marketing Director");
  await page.reload();
  // The country switch in the tender header (D40): scores in the Czech Republic.
  await page.getByRole("navigation", { name: "Country view" }).getByRole("link", { name: "Czech Republic" }).click();
  await expect(page.getByRole("heading", { name: "Scores in Czech Republic" })).toBeVisible();
  const strategyRow = page.getByRole("row", { name: /^Strategic & media approach/ });
  const tessarideStrategy = strategyRow.getByRole("cell").nth(1);
  await expect(tessarideStrategy).toContainText("Suggestion: 4 (does not count)");
  await expect(tessarideStrategy).toContainText(/4\.00\s*2 scorers/);
  await tessarideStrategy.getByRole("button", { name: "Accept 4" }).click();
  await expect(tessarideStrategy).toContainText("Write a comment of 10 to 1000 characters.");
  await tessarideStrategy.getByLabel("Your comment (required to accept or change)").fill("Agree: the hub model fits the brief.");
  await tessarideStrategy.getByRole("button", { name: "Accept 4" }).click();
  await expect(tessarideStrategy).toContainText("Suggestion 4 → accepted 4 by Ana Popescu");
  await expect(tessarideStrategy).toContainText(/4\.00\s*3 scorers/);

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Audit log/ }).click();
  const suggestionRow = page.getByRole("row").filter({ hasText: "Score suggestion · Tessaride Collective · Strategic & media approach" }).first();
  await expect(suggestionRow).toContainText("Ana Popescu");
  await expect(suggestionRow).toContainText("Suggested 4, final 4: Agree: the hub model fits the brief.");

  // Step 6: the memo. The three options are within the score tolerance, so it ranks none and sets out the
  // trade-off; it stays "Not approved" until an approver names an option with a reason.
  await page.goto("/tenders");
  await page.getByRole("link", { name: /group media buying for a multi-market brand campaign/ }).click();
  await page.getByRole("link", { name: "Memo", exact: true }).click();
  const memo = page.getByRole("article", { name: "Decision memo" });
  await expect(memo.getByText("Not approved", { exact: true })).toBeVisible();
  await expect(memo).toContainText("All three options are effectively equal on score");
  await expect(memo).toContainText("The decision rests on the trade-off below.");
  await expect(memo).toContainText(/Best mix \(4 agencies\) ranks first if price is weighted at [\d.]+% or more\./);
  await expect(memo).toContainText("a 5% cost difference is worth about 1.9 points");
  await expect(memo.getByRole("button", { name: "Approve as Ana Popescu" })).toBeEnabled();
  await expect(memo).toContainText("No procurement proposal yet.");

  // Petra (procurement) proposes an option with reasons; it sits apart from the computed evidence.
  await chooseUser(page, "Petra Valentová · Group Procurement Specialist");
  await page.reload();
  // DS3 (D54): a proposal needs locked quality scores; the memo says so and links to the Scoring tab.
  await memo.getByRole("region", { name: "Procurement proposal" }).getByRole("link", { name: "Lock them on the Scoring tab" }).click();
  await page.getByRole("button", { name: "Lock scores" }).click();
  await expect(page.getByRole("main")).toContainText("Locked by Petra Valentová on");
  await page.getByRole("link", { name: "Memo", exact: true }).click();
  const proposal = memo.getByRole("region", { name: "Procurement proposal" });
  await proposal.getByLabel("Proposed option").selectOption({ label: "Tessaride Collective alone" });
  await proposal.getByLabel("Reasons (required)").fill("One agency to manage with buyers in every market; 0.52% above the cheapest single network.");
  await proposal.getByRole("button", { name: "Save proposal" }).click();
  await expect(proposal).toContainText("Tessaride Collective alone, proposed by Petra Valentová");

  await chooseUser(page, "Martin Krejčí · Group Procurement Lead");
  await page.reload();
  await memo.getByLabel("Option to approve").selectOption({ label: "Best mix (4 agencies)" });
  await memo.getByRole("button", { name: "Approve as Martin Krejčí" }).click();
  await expect(memo).toContainText("Write a comment of 10 to 1000 characters.");
  await memo.getByLabel("Option to approve").selectOption({ label: "Best mix (4 agencies)" });
  await memo.getByLabel("Reason for the decision (required)").fill("Lowest cost; scores effectively equal; we take on coordinating four agencies.");
  await memo.getByRole("button", { name: "Approve as Martin Krejčí" }).click();
  await expect(memo.getByText(/^Approved: Best mix \(4 agencies\), by Martin Krejčí on /).first()).toBeVisible();
  await expect(memo).toContainText("Proposed by Petra Valentová, approved by Martin Krejčí. The procurement proposal was Tessaride Collective alone.");

  // The tender status follows the approval (one source of truth), in the tender header too.
  const memoUrl = page.url();
  await page.goto("/tenders");
  await expect(page.locator("header", { has: page.getByRole("heading", { level: 1 }) })).toContainText("Award approved: Best mix (4 agencies)");
  await page.goto(memoUrl);
  await expect(memo.getByText(/^Approved: Best mix/).first()).toBeVisible();

  // Printed, the memo fits one A4 page (content area at 96 dpi with 12 mm margins: about 703 × 1032 px)
  // and still carries the tender name, the date, the demo label and the agencies per option.
  await page.setViewportSize({ width: 703, height: 1000 });
  await page.emulateMedia({ media: "print" });
  await expectPrintedMemo(page);
});
