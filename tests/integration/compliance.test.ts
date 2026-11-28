import { and, desc, eq, gte } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { addChecklistItem, editChecklistItem, setChecklistArchived, setReviewStatus } from "@/db/mutations/compliance";
import { correctOfferField } from "@/db/mutations/offer-fields";
import { getChecklist, getTenderCompliance } from "@/db/queries/compliance";
import { auditLog, checklistItems, reviewItems } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { seedDatabase } from "../../seed/seed";
import { offerFieldId, offerId } from "../../seed/data/offers";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { dbNow } from "../support/db-clock";

// Runs on the Neon "test" branch; re-seeds afterwards to restore what it changes.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const user = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role };
};
const petra = user("petra");
const laura = user("laura");

// Review items are visitor data the seed does not own (D20), so this file clears the tender's own.
const clearReviews = () => db.delete(reviewItems).where(eq(reviewItems.tenderId, MAIN_TENDER_ID));
beforeAll(clearReviews);
afterAll(async () => {
  await clearReviews();
  await seedDatabase(urls.direct);
});

async function flagTypes() {
  const compliance = await getTenderCompliance(MAIN_TENDER_ID);
  return Object.fromEntries((compliance?.offers ?? []).map((o) => [o.agencyName, o.flags.map((f) => f.type).sort()]));
}

describe("seeded flags", () => {
  it("match the planned set for the four offers", async () => {
    expect(await flagTypes()).toEqual({
      "Ombrevale Media Network": ["auto_renewal", "retained_rebate"],
      "Tessaride Collective": ["notice_too_long", "payment_terms_not_stated"],
      "Wrzosmark Media": ["missing_audit_rights", "unclear_ip_ownership"],
      // Campaign data shared between client and agency: a term to negotiate (rule added after PR #15).
      "Oltenvia Media": ["ownership_not_client", "payment_terms_worse"],
    });
  });

  it("carry the passage for Oltenvia's shared campaign data", async () => {
    const compliance = await getTenderCompliance(MAIN_TENDER_ID);
    const flag = compliance?.offers.find((o) => o.agencyName === "Oltenvia Media")?.flags.find((f) => f.type === "ownership_not_client");
    expect(flag).toMatchObject({ kind: "term", location: "p. 2", detail: "Campaign data is shared between the client and the agency" });
    expect(flag?.quote).toBe("Creative work belongs to the client; campaign data is shared between the client and the agency.");
  });

  it("carry the clause 7.4 quote for Ombrevale's retained rebate", async () => {
    const compliance = await getTenderCompliance(MAIN_TENDER_ID);
    const flag = compliance?.offers.find((o) => o.agencyName === "Ombrevale Media Network")?.flags.find((f) => f.type === "retained_rebate");
    expect(flag).toMatchObject({ location: "p. 4", key: "retained_rebate:group" });
    // Clause 7.4's wording, verbatim (the recorded quote may or may not include the clause number).
    expect(flag?.quote).toMatch(/^(7\.4 )?Volume-related incentives received from media owners are retained by the Agency/);
  });

  it("disappear when the field is corrected: Tessaride notice to 90 days", async () => {
    const id = offerFieldId(offerId("tessaride"), null, "termination");
    const since = await dbNow();
    await correctOfferField(id, { value: { noticeDays: 90, autoRenewal: false, autoRenewalTermMonths: null }, reason: "Agency accepted 90 days" }, petra);
    expect((await flagTypes())["Tessaride Collective"]).toEqual(["payment_terms_not_stated"]);
    const rows = await db.select().from(auditLog).where(and(eq(auditLog.entityId, id), gte(auditLog.at, since)));
    expect(rows.map((r) => r.field).sort()).toEqual(["review_status", "value"]);
  });
});

describe("setReviewStatus", () => {
  const subject = { tenderId: MAIN_TENDER_ID, offerId: offerId("ombrevale"), subjectType: "flag" as const, subjectKey: "retained_rebate:group" };

  it("lets anyone send a flag to Legal, and audits it", async () => {
    const since = await dbNow();
    await setReviewStatus({ ...subject, status: "needs_legal_review", note: "Clause 7.4 keeps all rebates" }, petra);
    const compliance = await getTenderCompliance(MAIN_TENDER_ID);
    const flag = compliance?.offers.find((o) => o.offerId === subject.offerId)?.flags.find((f) => f.key === subject.subjectKey);
    expect(flag?.review).toMatchObject({ status: "needs_legal_review", note: "Clause 7.4 keeps all rebates", updatedByName: petra.name });
    const [row] = await db.select().from(auditLog).where(and(eq(auditLog.entity, "review_item"), gte(auditLog.at, since)));
    expect(row).toMatchObject({ field: "status", oldValue: null, newValue: "needs_legal_review", userName: petra.name });
  });

  it("refuses 'Reviewed by Legal' from a user without the Legal role", async () => {
    await expect(setReviewStatus({ ...subject, status: "reviewed_by_legal", note: null }, petra)).rejects.toThrow(/Legal role/);
  });

  it("accepts 'Reviewed by Legal' from Laura", async () => {
    await setReviewStatus({ ...subject, status: "reviewed_by_legal", note: "Negotiate pass-back" }, laura);
    const compliance = await getTenderCompliance(MAIN_TENDER_ID);
    const flag = compliance?.offers.find((o) => o.offerId === subject.offerId)?.flags.find((f) => f.key === subject.subjectKey);
    expect(flag?.review).toMatchObject({ status: "reviewed_by_legal", updatedByName: laura.name });
  });

  it("rejects a flag key that is not a flag of this offer", async () => {
    await expect(setReviewStatus({ ...subject, subjectKey: "payment_terms_worse:group", status: "needs_legal_review", note: null }, petra)).rejects.toThrow(
      /not a flag/,
    );
  });
});

describe("checklists", () => {
  it("are seeded as placeholders for every country and topic", async () => {
    const items = await getChecklist("CZ", false);
    expect(items).toHaveLength(4);
    expect(items.every((i) => i.isPlaceholder && i.text.startsWith("Placeholder:"))).toBe(true);
  });

  it("can be added, edited and archived by Legal only, each change audited", async () => {
    await expect(addChecklistItem({ countryCode: "CZ", topic: "sponsorship", text: "Check shirt sponsorship approvals" }, petra)).rejects.toThrow(/Legal role/);
    const since = await dbNow();
    const { id } = await addChecklistItem({ countryCode: "CZ", topic: "sponsorship", text: "Check shirt sponsorship approvals" }, laura);
    await editChecklistItem(id, "Check shirt and stadium sponsorship approvals", laura);
    await setChecklistArchived(id, true, laura);
    const [item] = await db.select().from(checklistItems).where(eq(checklistItems.id, id));
    expect(item).toMatchObject({ text: "Check shirt and stadium sponsorship approvals", isPlaceholder: false, archived: true });
    expect((await getChecklist("CZ", false)).some((i) => i.id === id)).toBe(false);
    expect((await getChecklist("CZ", true)).some((i) => i.id === id)).toBe(true);
    const rows = await db.select().from(auditLog).where(and(eq(auditLog.entityId, id), gte(auditLog.at, since))).orderBy(desc(auditLog.at));
    expect(rows.map((r) => r.field).sort()).toEqual(["archived", "text", "text"]);
    await db.delete(checklistItems).where(eq(checklistItems.id, id));
  });
});

describe("Legal review of a changed fact", () => {
  const tessaride = offerId("tessaride");
  const termination = offerFieldId(tessaride, null, "termination");
  const notice = (days: number) => ({ value: { noticeDays: days, autoRenewal: false, autoRenewalTermMonths: null }, reason: `Agency now offers ${days} days` });
  const noticeFlag = async () =>
    (await getTenderCompliance(MAIN_TENDER_ID))?.offers.find((o) => o.offerId === tessaride)?.flags.find((f) => f.type === "notice_too_long");

  it("120 days reviewed; corrected to 90 the flag is gone; corrected to 150 it is back and needs re-review", async () => {
    await seedDatabase(urls.direct);
    await clearReviews();
    await setReviewStatus(
      { tenderId: MAIN_TENDER_ID, offerId: tessaride, subjectType: "flag", subjectKey: "notice_too_long:group", status: "reviewed_by_legal", note: "120 days acceptable" },
      laura,
    );
    expect((await noticeFlag())?.review).toMatchObject({ status: "reviewed_by_legal", state: "reviewed" });

    await correctOfferField(termination, notice(90), petra);
    expect(await noticeFlag()).toBeUndefined();

    await correctOfferField(termination, notice(150), petra);
    const flag = await noticeFlag();
    expect(flag?.detail).toBe("150 days' notice; the tender allows at most 90 days");
    expect(flag?.review).toMatchObject({ status: "reviewed_by_legal", state: "outdated" });

    // Laura reviews the new value: current again, with what she saw stored.
    await setReviewStatus(
      { tenderId: MAIN_TENDER_ID, offerId: tessaride, subjectType: "flag", subjectKey: "notice_too_long:group", status: "reviewed_by_legal", note: "120 days acceptable" },
      laura,
    );
    expect((await noticeFlag())?.review).toMatchObject({ state: "reviewed" });
  });

  it("treats a checklist item whose text changed after review as needing re-review", async () => {
    const [item] = await getChecklist("PL", false);
    const wrzosmark = offerId("wrzosmark");
    const reviewOf = async () =>
      (await getTenderCompliance(MAIN_TENDER_ID))?.offers.find((o) => o.offerId === wrzosmark)?.checklist.find((i) => i.id === item.id)?.review;
    await setReviewStatus({ tenderId: MAIN_TENDER_ID, offerId: wrzosmark, subjectType: "checklist_item", subjectKey: item.id, status: "reviewed_by_legal", note: null }, laura);
    expect(await reviewOf()).toMatchObject({ state: "reviewed" });
    await editChecklistItem(item.id, `${item.text} Include stadium boards.`, laura);
    expect(await reviewOf()).toMatchObject({ state: "outdated" });
  });
});
