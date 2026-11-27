import { and, eq, gte } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { approveMemo } from "@/db/mutations/memo";
import { resolveSuggestion } from "@/db/mutations/scoring";
import { setCoordinationCost } from "@/db/mutations/tender-settings";
import { getMemo } from "@/db/queries/memo";
import { auditLog, memoApprovals } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { seedDatabase } from "../../seed/seed";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { seedUuid } from "../../seed/ids";

// Runs on the Neon "test" branch. Approvals are visitor data the seed does not own; this file clears them.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const user = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role, canApprove: u.canApprove };
};
const petra = user("petra");
const martin = user("martin");
const ana = user("ana");
const clearApprovals = () => db.delete(memoApprovals).where(eq(memoApprovals.tenderId, MAIN_TENDER_ID));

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
    expect(memo?.tradeOff.cost[0]).toBe("Best mix (4 agencies): 9,807,228.82 EUR, the lowest cost.");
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
    const since = new Date();
    await approveMemo({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", comment: "Lowest cost; we accept coordinating four agencies." }, martin);
    const approved = await getMemo(MAIN_TENDER_ID);
    expect(approved?.status).toMatchObject({ kind: "approved", approval: { optionLabel: "Best mix (4 agencies)", approvedByName: martin.name } });
    const [row] = await db.select().from(auditLog).where(and(eq(auditLog.entity, "memo"), gte(auditLog.at, since)));
    expect(row).toMatchObject({ field: "approval", newValue: "Best mix (4 agencies)", userName: martin.name });

    await setCoordinationCost(MAIN_TENDER_ID, "10000.00", martin);
    const after = await getMemo(MAIN_TENDER_ID);
    expect(after?.status.kind).toBe("out_of_date");
    // The approved version stays viewable.
    expect(after?.status.kind !== "not_approved" && after?.status.approval.snapshot.tradeOff.cost[0]).toBe("Best mix (4 agencies): 9,807,228.82 EUR, the lowest cost.");
    await setCoordinationCost(MAIN_TENDER_ID, "0.00", martin);
  });
});
