import { and, eq, gte } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { lockScores } from "@/db/mutations/blind-scoring";
import { approveMemo } from "@/db/mutations/memo";
import { proposeOption } from "@/db/mutations/memo-proposal";
import { resolveSuggestion } from "@/db/mutations/scoring";
import { setCoordinationCost } from "@/db/mutations/tender-settings";
import { getMemo, getTenderStatusLabel } from "@/db/queries/memo";
import { auditLog, memoApprovals, memoProposals } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { seedDatabase } from "../../seed/seed";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { seedUuid } from "../../seed/ids";
import { dbNow } from "../support/db-clock";

// Runs on the Neon "test" branch. Approvals and proposals are visitor data the seed does not own; this file clears them.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const user = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role, canApprove: u.canApprove };
};
const petra = user("petra");
const martin = user("martin");
const ana = user("ana");
const laura = user("laura");
const clearApprovals = async () => {
  await db.delete(memoApprovals).where(eq(memoApprovals.tenderId, MAIN_TENDER_ID));
  await db.delete(memoProposals).where(eq(memoProposals.tenderId, MAIN_TENDER_ID));
};

beforeAll(clearApprovals);
afterAll(async () => {
  await clearApprovals();
  await seedDatabase(urls.direct);
});

describe("memo on the seeded tender", () => {
  it("does not rank the three options: they are within 0.71 points, and the decision rests on the trade-off", async () => {
    const memo = (await getMemo(MAIN_TENDER_ID))?.memo;
    expect(memo?.scoreSummary).toMatchObject({ kind: "near_tie" });
    // Unrounded 83.2135 − 82.5079: the same 0.71 the score badges show.
    expect(memo?.scoreSummary.text).toContain("All three options are effectively equal on score: they are within 0.71 points of each other");
    expect(memo?.options.map((o) => [o.label, o.score && Number(o.score).toFixed(2)])).toEqual([
      ["Ombrevale Media Network alone", "83.21"],
      ["Tessaride Collective alone", "83.02"],
      ["Best mix (4 agencies)", "82.51"],
    ]);
  });

  it("states the trade-off, the price-weight sensitivity and the formula's effect", async () => {
    const memo = (await getMemo(MAIN_TENDER_ID))?.memo;
    expect(memo?.tradeOff.cost[0]).toBe("Best mix (4 agencies): 9,807,228.82 EUR, 518,662.86 EUR (5.02%) below the cheapest single network.");
    expect(memo?.tradeOff.agencies).toContain("Best mix (4 agencies): 4 agencies to manage.");
    expect(memo?.tradeOff.criteria).toHaveLength(2);
    expect(memo?.sensitivity.some((s) => /^Best mix \(4 agencies\) ranks first if price is weighted at [\d.]+% or more\.$/.test(s))).toBe(true);
    expect(memo?.formulaEffect).toContain("a 5% cost difference is worth about 1.9 points");
  });

  it("lists open questions and risks from the offers", async () => {
    const memo = (await getMemo(MAIN_TENDER_ID))?.memo;
    expect(memo?.openQuestions).toContainEqual({ agencyName: "Tessaride Collective", text: "Payment terms: not stated in the offer." });
    expect(memo?.risks.map((r) => `${r.agencyName}: ${r.label}`)).toContain("Ombrevale Media Network: Retained rebates");
  });
});

describe("approveMemo", () => {
  it("is refused to non-approvers, without a comment, and while a suggestion is pending", async () => {
    await expect(approveMemo({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", comment: "Lowest cost, approved." }, petra)).rejects.toThrow(/approvers/);
    await expect(approveMemo({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", comment: "ok" }, martin)).rejects.toThrow(/comment/);
    await expect(approveMemo({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", comment: "Lowest cost, approved." }, martin)).rejects.toThrow(/pending/);
    expect((await getMemo(MAIN_TENDER_ID))?.status.kind).toBe("not_approved");
  });

  it("records a named approval, then goes out of date when an input changes", async () => {
    await resolveSuggestion(
      { tenderId: MAIN_TENDER_ID, suggestionId: seedUuid("suggestion:tessaride:strategy"), mode: "accept", score: "", comment: "Agree with the suggestion." },
      ana,
    );
    const since = await dbNow();
    await approveMemo({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", comment: "Lowest cost; we accept coordinating four agencies." }, martin);
    const approved = await getMemo(MAIN_TENDER_ID);
    expect(approved?.status).toMatchObject({ kind: "approved", approval: { optionLabel: "Best mix (4 agencies)", approvedByName: martin.name } });
    const [row] = await db.select().from(auditLog).where(and(eq(auditLog.entity, "memo"), gte(auditLog.at, since)));
    expect(row).toMatchObject({ field: "approval", newValue: "Best mix (4 agencies)", userName: martin.name });

    await setCoordinationCost(MAIN_TENDER_ID, "10000.00", martin);
    const after = await getMemo(MAIN_TENDER_ID);
    expect(after?.status.kind).toBe("out_of_date");
    // The approved version stays viewable.
    expect(after?.status.kind !== "not_approved" && after?.status.approval.snapshot.tradeOff.cost[0]).toBe(
      "Best mix (4 agencies): 9,807,228.82 EUR, 518,662.86 EUR (5.02%) below the cheapest single network.",
    );
    await setCoordinationCost(MAIN_TENDER_ID, "0.00", martin);
  });
});

describe("procurement proposal and tender status", () => {
  it("is entered by the procurement role, audited, and makes an earlier approval out of date", async () => {
    // The previous test left a current approval of the best mix.
    expect(await getTenderStatusLabel(MAIN_TENDER_ID, "evaluation")).toBe("Award approved: Best mix (4 agencies)");

    const reasons = "One agency to manage, local buyers in every market; 0.52% above the cheapest single network.";
    await expect(proposeOption({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", reasons }, laura)).rejects.toThrow(/procurement role/);
    // DS3 (D54): a proposal needs locked quality scores.
    await expect(proposeOption({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", reasons }, petra)).rejects.toThrow(/Lock the quality scores/);
    await lockScores(MAIN_TENDER_ID, petra);
    const since = await dbNow();
    const tessaride = (await getMemo(MAIN_TENDER_ID))?.memo.options.find((o) => o.label === "Tessaride Collective alone");
    if (!tessaride) throw new Error("option missing");
    await proposeOption({ tenderId: MAIN_TENDER_ID, optionId: tessaride.id, reasons }, petra);

    const memo = await getMemo(MAIN_TENDER_ID);
    expect(memo?.memo.proposal).toMatchObject({ optionLabel: "Tessaride Collective alone", reasons, proposedByName: petra.name });
    expect(memo?.status.kind).toBe("out_of_date");
    expect(await getTenderStatusLabel(MAIN_TENDER_ID, "evaluation")).toBe("In evaluation (approval out of date)");
    const [row] = await db.select().from(auditLog).where(and(eq(auditLog.field, "proposal"), gte(auditLog.at, since)));
    expect(row).toMatchObject({ entity: "memo", newValue: "Tessaride Collective alone", note: reasons, userName: petra.name });
  });

  it("lets the approver approve a different option than proposed, keeping both on record", async () => {
    await approveMemo({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", comment: "Saving outweighs managing four agencies." }, martin);
    const memo = await getMemo(MAIN_TENDER_ID);
    expect(memo?.status).toMatchObject({ kind: "approved", approval: { optionLabel: "Best mix (4 agencies)" } });
    expect(memo?.status.kind !== "not_approved" && memo?.status.approval.snapshot.proposal?.optionLabel).toBe("Tessaride Collective alone");
    expect(await getTenderStatusLabel(MAIN_TENDER_ID, "evaluation")).toBe("Award approved: Best mix (4 agencies)");
  });

  it("four eyes: whoever made the proposal cannot approve; another approver can", async () => {
    await proposeOption({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", reasons: "Lowest cost; four agencies are manageable." }, martin);
    await expect(
      approveMemo({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", comment: "Approving my own proposal." }, martin),
    ).rejects.toThrow("Martin Krejčí made the procurement proposal, so another approver must approve (four-eyes rule): Ana Popescu.");
    await approveMemo({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", comment: "Checked the trade-off; agreed." }, ana);
    const memo = await getMemo(MAIN_TENDER_ID);
    expect(memo?.status.kind).toBe("approved");
    if (memo?.status.kind !== "approved") return;
    expect([memo.status.approval.snapshot.proposal?.proposedByName, memo.status.approval.approvedByName]).toEqual(["Martin Krejčí", "Ana Popescu"]);
  });

  it("says 'In evaluation' without an approval", async () => {
    await clearApprovals();
    expect(await getTenderStatusLabel(MAIN_TENDER_ID, "evaluation")).toBe("In evaluation");
  });
});
