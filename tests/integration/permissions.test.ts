import { and, eq, gte } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { addFieldComment, confirmOfferField, correctOfferField } from "@/db/mutations/offer-fields";
import { getFieldComments } from "@/db/queries/offers";
import { auditLog, offerFields } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { offerFieldId, offerId } from "../../seed/data/offers";
import { SEED_USERS } from "../../seed/data/users";
import { resetDemo } from "../../seed/reset";
import { dbNow } from "../support/db-clock";

// After PR #20: confirming or correcting a figure that feeds the cost model is a procurement-role action, enforced
// in the mutations; other roles comment for procurement. Non-cost fields are unchanged. Test branch, reset around.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const user = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role };
};
const petra = user("petra");
const ana = user("ana");
const laura = user("laura");
const ombrevale = offerId("ombrevale");
const tvCz = offerFieldId(ombrevale, "CZ", "cpm.tv");
const commissionCz = offerFieldId(ombrevale, "CZ", "commission");
const team = offerFieldId(ombrevale, null, "proposed_team");

beforeAll(() => resetDemo(urls.direct));
afterAll(() => resetDemo(urls.direct));

const field = async (id: string) => (await db.select().from(offerFields).where(eq(offerFields.id, id)))[0];
const auditSince = (id: string, since: Date) => db.select().from(auditLog).where(and(eq(auditLog.entityId, id), gte(auditLog.at, since)));

describe("figures that feed the cost model", () => {
  it("cannot be corrected or confirmed by a non-procurement user; nothing changes and nothing is audited", async () => {
    const before = await field(tvCz);
    const since = await dbNow();
    for (const actor of [ana, laura]) {
      await expect(correctOfferField(tvCz, { value: { amount: "1.00", currency: "CZK" }, reason: "Test" }, actor)).rejects.toThrow(/Only the procurement role/);
      await expect(confirmOfferField(commissionCz, actor)).rejects.toThrow(/Only the procurement role/);
    }
    expect(await field(tvCz)).toEqual(before);
    expect(await auditSince(tvCz, since)).toEqual([]);
  });

  it("are corrected by the procurement role as before", async () => {
    expect(await correctOfferField(tvCz, { value: { amount: "88.00", currency: "CZK" }, reason: "Test by procurement" }, petra)).toEqual({ changed: true });
    expect((await field(tvCz)).value).toEqual({ amount: "88.00", currency: "CZK" });
  });
});

describe("other fields", () => {
  it("are still confirmed by any role", async () => {
    expect((await field(team)).reviewStatus).toBe("pending");
    expect(await confirmOfferField(team, ana)).toEqual({ changed: true });
  });
});

describe("comments for procurement", () => {
  it("are added by any role, listed on the field and audited", async () => {
    const since = await dbNow();
    await addFieldComment(tvCz, "  The TV CPM looks   low against the rate card on page 2. ", ana);
    const comments = await getFieldComments(tvCz);
    expect(comments.map((c) => [c.text, c.authorName])).toContainEqual(["The TV CPM looks low against the rate card on page 2.", ana.name]);
    const audit = await auditSince(tvCz, since);
    expect(audit.map((a) => [a.field, a.newValue, a.userName])).toEqual([["comment", "The TV CPM looks low against the rate card on page 2.", ana.name]]);
    await expect(addFieldComment(tvCz, " a ", ana)).rejects.toThrow(/3 to 1000 characters/);
  });
});
