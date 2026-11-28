import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { getMemo } from "@/db/queries/memo";
import { getNegotiation } from "@/db/queries/negotiation";
import { getReport } from "@/db/queries/report";
import { auditLog, memoApprovals, memoProposals, offerFields, scores, scoreSuggestions } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { dec, formatMoney, formatPct } from "@/domain/calc";
import { todayInPrague } from "@/lib/today";
import { COMPLETED_STEP_IDS } from "../../seed/complete-tender";
import { COMPLETED_DAYS_AGO, COMPLETED_TENDER_ID, completedOfferId } from "../../seed/data/completed-tender";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { seedClock } from "../../seed/ids";
import { resetDemo } from "../../seed/reset";
import { seedDatabase } from "../../seed/seed";

// Runs on the Neon "test" branch: the completed tender (owner, after PR #21), its figures from the app's own
// functions, pinned. The main tender's pinned totals hold beside it.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const name = (key: string) => SEED_USERS.find((u) => u.key === key)?.name;
const offerIds = [completedOfferId("tatrion"), completedOfferId("adrivale")];
const now = new Date();

beforeAll(async () => {
  await resetDemo(urls.direct, now);
});
afterAll(async () => {
  await resetDemo(urls.direct);
});

describe("the completed tender", () => {
  it("has every field confirmed; the one revised figure is a correction that says where it comes from", async () => {
    const rows = await db.select().from(offerFields).where(inArray(offerFields.offerId, offerIds));
    expect(rows).toHaveLength(44);
    expect(rows.filter((r) => r.reviewStatus === "pending")).toEqual([]);
    const corrected = rows.filter((r) => r.reviewStatus === "corrected");
    expect(corrected.map((r) => [r.fieldKey, r.countryCode, r.value, r.correctionReason])).toEqual([
      ["fixed_fee_annual", "SK", { amount: "21500", currency: "EUR", tiers: null }, "Revised in round 1: Revised offer, round 1, p. 1"],
    ]);
  });

  it("has every quality criterion scored by its three scorers and no suggestion waiting", async () => {
    const given = await db.select().from(scores).where(eq(scores.tenderId, COMPLETED_TENDER_ID));
    expect(given).toHaveLength(20);
    expect(await db.select().from(scoreSuggestions).where(eq(scoreSuggestions.tenderId, COMPLETED_TENDER_ID))).toEqual([]);
  });

  it("prices each option with the existing functions", async () => {
    const memo = await getMemo(COMPLETED_TENDER_ID);
    expect(memo?.memo.options.map((o) => [o.label, o.totalEur && formatMoney(dec(o.totalEur), "EUR"), o.complete])).toEqual([
      ["Tatrion Media Partners alone", "728,053.33 EUR", true],
      ["Adrivale Media alone", "724,663.77 EUR", true],
      ["Best mix (2 agencies)", "708,417.11 EUR", true],
    ]);
    expect(memo?.memo.openQuestions).toEqual([]);
    expect(memo?.memo.pendingSuggestions).toBe(0);
  });

  it("is approved by Martin on Petra's proposal (four eyes), and the approval is current", async () => {
    const memo = await getMemo(COMPLETED_TENDER_ID);
    expect(memo?.memo.proposal).toMatchObject({ optionLabel: "Adrivale Media alone", proposedByName: name("petra") });
    expect(memo?.status).toMatchObject({ kind: "approved", approval: { optionLabel: "Adrivale Media alone", approvedByName: name("martin") } });

    const clock = seedClock(now);
    const audit = await db
      .select({ id: auditLog.id, field: auditLog.field, userName: auditLog.userName, at: auditLog.at })
      .from(auditLog)
      .where(and(eq(auditLog.tenderId, COMPLETED_TENDER_ID), eq(auditLog.entity, "memo")));
    expect(audit.map((a) => [a.id, a.field, a.userName, a.at.toISOString().slice(0, 10)]).sort()).toEqual(
      [
        [COMPLETED_STEP_IDS.audit("memo", "approval", COMPLETED_TENDER_ID), "approval", name("martin"), clock.daysAgo(COMPLETED_DAYS_AGO.approved)],
        [COMPLETED_STEP_IDS.audit("memo", "proposal", COMPLETED_TENDER_ID), "proposal", name("petra"), clock.daysAgo(COMPLETED_DAYS_AGO.proposed)],
      ].sort(),
    );
  });

  it("saves 4,500.00 EUR in negotiation on Adrivale's first offer, and nothing on Tatrion's", async () => {
    const offers = (await getNegotiation(COMPLETED_TENDER_ID, null)) ?? [];
    const saving = (agency: string) => offers.find((o) => o.agencyName === agency)?.groupFigures.saving;
    const adrivale = saving("Adrivale Media");
    expect(adrivale?.comparable && [formatMoney(adrivale.firstEur, "EUR"), formatMoney(adrivale.currentEur, "EUR"), formatMoney(adrivale.savingEur, "EUR"), formatPct(adrivale.savingPct, 2)]).toEqual([
      "729,163.77 EUR",
      "724,663.77 EUR",
      "4,500.00 EUR",
      "0.62%",
    ]);
    expect(saving("Tatrion Media Partners")).toMatchObject({ comparable: true });
    expect(offers.find((o) => o.agencyName === "Tatrion Media Partners")?.revisions).toEqual([]);
  });

  it("counts on the dashboard: an approved saving against its baseline and a negotiation saving, apart", async () => {
    const r = await getReport({ period: null, country: null, today: todayInPrague() });
    const row = r.baseline.find((b) => b.tenderId === COMPLETED_TENDER_ID);
    expect(row?.saving.ok && [formatMoney(row.saving.baselineEur, "EUR"), formatMoney(row.saving.approvedEur, "EUR"), formatMoney(row.saving.savingEur, "EUR"), formatPct(row.saving.savingPct, 2)]).toEqual([
      "770,000.00 EUR",
      "724,663.77 EUR",
      "45,336.23 EUR",
      "5.89%",
    ]);
    expect(r.negotiation.map((n) => [n.reference, n.agencyName])).toEqual([[row?.reference, "Adrivale Media"]]);
    expect(r.inProgress.map((t) => t.tenderId)).toEqual([MAIN_TENDER_ID]);
  });

  it("leaves the main tender's pinned totals as they were", async () => {
    const memo = await getMemo(MAIN_TENDER_ID);
    expect(memo?.memo.options.map((o) => o.totalEur && formatMoney(dec(o.totalEur), "EUR"))).toEqual(["10,379,460.39 EUR", "10,325,891.68 EUR", "9,807,228.82 EUR"]);
  });

  it("seeds again without a reset to the same state: one proposal, one approval, still current", async () => {
    await seedDatabase(urls.direct, now);
    expect(await db.select().from(memoProposals).where(eq(memoProposals.tenderId, COMPLETED_TENDER_ID))).toHaveLength(1);
    expect(await db.select().from(memoApprovals).where(eq(memoApprovals.tenderId, COMPLETED_TENDER_ID))).toHaveLength(1);
    expect((await getMemo(COMPLETED_TENDER_ID))?.status.kind).toBe("approved");
  });
});
