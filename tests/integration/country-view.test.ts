import { and, desc, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { setReviewStatus } from "@/db/mutations/compliance";
import { approveMemo } from "@/db/mutations/memo";
import { proposeOption } from "@/db/mutations/memo-proposal";
import { submitScore } from "@/db/mutations/scoring";
import { setHomeCountry } from "@/db/mutations/users";
import { getUser } from "@/db/queries/users";
import { auditLog, memoApprovals, memoProposals, reviewItems, scores } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { seedDatabase } from "../../seed/seed";
import { offerId } from "../../seed/data/offers";
import { criterionId } from "../../seed/data/scores";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";

// Runs on the Neon "test" branch. D42: home countries and the two local marketing managers.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const seeded = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role, canApprove: u.canApprove };
};
const zofia = seeded("zofia");
const ilinca = seeded("ilinca");
const petra = seeded("petra");

// The seed never deletes rows it did not create (D20): remove what this file adds, so later files see the seeded scores.
afterAll(async () => {
  await db.delete(scores).where(eq(scores.scorerId, zofia.id));
  await db.delete(memoProposals).where(eq(memoProposals.tenderId, MAIN_TENDER_ID));
  await db.delete(memoApprovals).where(eq(memoApprovals.tenderId, MAIN_TENDER_ID));
  await db.delete(reviewItems).where(eq(reviewItems.tenderId, MAIN_TENDER_ID));
  await seedDatabase(urls.direct);
});

describe("home countries (D42)", () => {
  it("are seeded for the two local users only", async () => {
    const homes = await Promise.all(SEED_USERS.map(async (u) => [u.key, (await getUser(u.id))?.homeCountry]));
    expect(Object.fromEntries(homes)).toEqual({ petra: null, martin: null, ana: null, tomasz: null, ivana: null, laura: null, zofia: "PL", ilinca: "RO" });
  });

  it("can be changed, with an audit row, and refuse a country outside the group", async () => {
    await setHomeCountry(petra.id, "CZ", petra);
    expect((await getUser(petra.id))?.homeCountry).toBe("CZ");
    const [row] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entity, "user"), eq(auditLog.entityId, petra.id)))
      .orderBy(desc(auditLog.at))
      .limit(1);
    expect(row).toMatchObject({ field: "home_country", oldValue: null, newValue: "CZ", userName: petra.name, tenderId: null });
    expect(await setHomeCountry(petra.id, "CZ", petra)).toEqual({ changed: false });
    await expect(setHomeCountry(petra.id, "DE", petra)).rejects.toThrow("Choose one of the group's countries, or none.");
    await setHomeCountry(petra.id, null, petra);
    expect((await getUser(petra.id))?.homeCountry).toBeNull();
  });
});

describe("local marketing managers (D42)", () => {
  it("score quality criteria and send items to Legal", async () => {
    const input = { tenderId: MAIN_TENDER_ID, offerId: offerId("wrzosmark"), criterionId: criterionId(MAIN_TENDER_ID, "team"), score: "4", comment: "Strong local team in Warsaw." };
    await submitScore(input, zofia);
    const [row] = await db.select().from(scores).where(and(eq(scores.criterionId, input.criterionId), eq(scores.scorerId, zofia.id)));
    expect(row?.score).toBe(4);
    await setReviewStatus(
      { tenderId: MAIN_TENDER_ID, offerId: offerId("ombrevale"), subjectType: "flag", subjectKey: "retained_rebate:group", status: "needs_legal_review", note: null },
      ilinca,
    );
  });

  it("cannot make the procurement proposal or approve", async () => {
    await expect(proposeOption({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", reasons: "Lowest cost in Poland too." }, zofia)).rejects.toThrow(
      "Only the procurement role enters the procurement proposal.",
    );
    await expect(approveMemo({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", comment: "Fine for Romania." }, ilinca)).rejects.toThrow(
      "Only Ana Popescu or Martin Krejčí (approvers) can approve.",
    );
  });
});
