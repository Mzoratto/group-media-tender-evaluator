import { and, eq, gte } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { lockScores, setBlindMode, unlockScores } from "@/db/mutations/blind-scoring";
import { getScoresBeforeBlinding } from "@/db/queries/blinding";
import { BLIND_QUALITY_REASON } from "@/domain/blinding";
import { proposeOption } from "@/db/mutations/memo-proposal";
import { resolveSuggestion, submitScore } from "@/db/mutations/scoring";
import { auditLog, criteria, tenders } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { offerId } from "../../seed/data/offers";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { seedUuid } from "../../seed/ids";
import { resetDemo } from "../../seed/reset";
import { dbNow } from "../support/db-clock";

// Runs on the Neon "test" branch: blind mode and score locking (DS3, D53/D54) through the mutations the app uses.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const user = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role, canApprove: u.canApprove };
};
const petra = user("petra");
const tomasz = user("tomasz");
const ana = user("ana");
const martin = user("martin");

const criterionNamed = async (name: string) => {
  const [c] = await db.select({ id: criteria.id }).from(criteria).where(and(eq(criteria.tenderId, MAIN_TENDER_ID), eq(criteria.name, name)));
  if (!c) throw new Error(`${name} criterion missing`);
  return c.id;
};

const strategy = () => criterionNamed("Strategic & media approach");

beforeAll(async () => {
  await resetDemo(urls.direct);
});
afterAll(async () => {
  await resetDemo(urls.direct);
});

describe("blind mode", () => {
  it("before it is on, procurement may still score a quality criterion", async () => {
    const score = { tenderId: MAIN_TENDER_ID, offerId: offerId("oltenvia"), criterionId: await strategy(), score: "3", comment: "Seen at the pitch, before blinding." };
    expect(await submitScore(score, petra)).toEqual({ changed: true });
  });

  it("is set by procurement only, and audited", async () => {
    await expect(setBlindMode(MAIN_TENDER_ID, true, tomasz)).rejects.toThrow(/procurement role/);
    const since = await dbNow();
    expect(await setBlindMode(MAIN_TENDER_ID, true, petra)).toEqual({ changed: true });
    expect(await setBlindMode(MAIN_TENDER_ID, true, petra)).toEqual({ changed: false });
    const [t] = await db.select({ blindMode: tenders.blindMode }).from(tenders).where(eq(tenders.id, MAIN_TENDER_ID));
    expect(t.blindMode).toBe(true);
    const rows = await db.select().from(auditLog).where(and(eq(auditLog.tenderId, MAIN_TENDER_ID), eq(auditLog.field, "blind_mode"), gte(auditLog.at, since)));
    expect(rows.map((r) => [r.oldValue, r.newValue, r.userName])).toEqual([[false, true, petra.name]]);
  });

  it("while on, someone who sees the names cannot score a quality criterion; procurement keeps commercial criteria", async () => {
    const quality = { tenderId: MAIN_TENDER_ID, offerId: offerId("ombrevale"), criterionId: await strategy(), score: "4", comment: "Strong group plan across markets." };
    await expect(submitScore(quality, petra)).rejects.toThrow(BLIND_QUALITY_REASON);
    await expect(
      resolveSuggestion({ tenderId: MAIN_TENDER_ID, suggestionId: seedUuid("suggestion:tessaride:strategy"), mode: "accept", score: "", comment: "Agree with the suggestion." }, martin),
    ).rejects.toThrow(BLIND_QUALITY_REASON);

    const commercial = { tenderId: MAIN_TENDER_ID, offerId: offerId("ombrevale"), criterionId: await criterionNamed("Commercial terms"), score: "3", comment: "Rebates retained; otherwise standard terms." };
    expect(await submitScore(commercial, petra)).toEqual({ changed: true });
    expect(await submitScore(quality, tomasz)).toEqual({ changed: true });
  });

  it("lists the quality scores given before blinding by someone who sees the names", async () => {
    const rows = await getScoresBeforeBlinding(MAIN_TENDER_ID);
    expect(rows.map((r) => [r.agencyName, r.criterionName, r.scorerName, r.score])).toEqual([["Oltenvia Media", "Strategic & media approach", petra.name, 3]]);
  });
});

describe("score locking", () => {
  it("is set by procurement only, audited, and blocks every score change while locked", async () => {
    const criterionId = await strategy();
    const score = { tenderId: MAIN_TENDER_ID, offerId: offerId("ombrevale"), criterionId, score: "3", comment: "Changed my mind after the pitch." };
    await expect(lockScores(MAIN_TENDER_ID, tomasz)).rejects.toThrow(/procurement role/);
    const since = await dbNow();
    expect(await lockScores(MAIN_TENDER_ID, petra)).toEqual({ changed: true });

    await expect(submitScore(score, tomasz)).rejects.toThrow(/Quality scores are locked/);
    await expect(
      resolveSuggestion({ tenderId: MAIN_TENDER_ID, suggestionId: seedUuid("suggestion:tessaride:strategy"), mode: "accept", score: "", comment: "Agree with the suggestion." }, ana),
    ).rejects.toThrow(/Quality scores are locked/);

    const rows = await db.select().from(auditLog).where(and(eq(auditLog.tenderId, MAIN_TENDER_ID), eq(auditLog.field, "scores_locked"), gte(auditLog.at, since)));
    expect(rows.map((r) => [r.oldValue, r.newValue, r.userName])).toEqual([[false, true, petra.name]]);
  });

  it("allows a procurement proposal only while locked", async () => {
    const reasons = "Lowest cost; four agencies are manageable.";
    expect(await proposeOption({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", reasons }, petra)).toEqual({ changed: true });
  });

  it("unlocks only with a reason, audited with that reason, and scores can change again", async () => {
    await expect(unlockScores(MAIN_TENDER_ID, "short", petra)).rejects.toThrow(/10 to 1000 characters/);
    await expect(unlockScores(MAIN_TENDER_ID, "A scorer was missing from the panel.", tomasz)).rejects.toThrow(/procurement role/);
    const since = await dbNow();
    expect(await unlockScores(MAIN_TENDER_ID, "A scorer was missing from the panel.", petra)).toEqual({ changed: true });
    const rows = await db.select().from(auditLog).where(and(eq(auditLog.tenderId, MAIN_TENDER_ID), eq(auditLog.field, "scores_locked"), gte(auditLog.at, since)));
    expect(rows.map((r) => [r.oldValue, r.newValue, r.note])).toEqual([[true, false, "A scorer was missing from the panel."]]);

    const criterionId = await strategy();
    expect(await submitScore({ tenderId: MAIN_TENDER_ID, offerId: offerId("ombrevale"), criterionId, score: "3", comment: "Changed my mind after the pitch." }, tomasz)).toEqual({
      changed: true,
    });
    await expect(proposeOption({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", reasons: "A new proposal after the unlock." }, petra)).rejects.toThrow(
      /Lock the quality scores/,
    );
  });
});
