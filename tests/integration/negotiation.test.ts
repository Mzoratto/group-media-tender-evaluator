import { and, eq, gte } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { confirmRevision, logRevision, openRound, recordReply, rejectRevision } from "@/db/mutations/negotiation";
import { getBidderTextContext } from "@/db/queries/bidder-text";
import { getNegotiation, getNegotiationCounts } from "@/db/queries/negotiation";
import { getCostInputs } from "@/db/queries/tenders";
import { auditLog, negotiationRevisions, negotiationRounds, offerFields } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { awardScenarios, dec, formatMoney, offerCosts, scenarioFactor, ZERO } from "@/domain/calc";
import { checkBidderText } from "@/domain/bidder-text";
import { todayInPrague } from "@/lib/today";
import { scenarioOffers } from "@/lib/tender-costs";
import { OMBREVALE_ROUND_1_ID, OMBREVALE_TV_CPM_REVISION_ID, TESSARIDE_ROUND_1_ID } from "../../seed/data/negotiation";
import { offerFieldId, offerId } from "../../seed/data/offers";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { resetDemo } from "../../seed/reset";
import { dbNow } from "../support/db-clock";

// Negotiation rounds and revised figures (slice 12) on the Neon "test" branch. The demo reset before and after
// removes what this adds and restores the field the confirmation changes.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const user = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role };
};
const petra = user("petra");
const tomasz = user("tomasz");
const ombrevale = offerId("ombrevale");
const tessaride = offerId("tessaride");
const tvCz = offerFieldId(ombrevale, "CZ", "cpm.tv");

beforeAll(() => resetDemo(urls.direct));
afterAll(() => resetDemo(urls.direct));

async function groupTotals() {
  const inputs = await getCostInputs(MAIN_TENDER_ID);
  if (!inputs) throw new Error("seeded tender missing");
  const results = awardScenarios(scenarioOffers(inputs, scenarioFactor(dec("0"))), inputs.countries, dec("0"));
  return Object.fromEntries(results.map((r) => [r.label, r.totalEur ? formatMoney(r.totalEur, "EUR") : null]));
}

async function ombrevaleTotal(): Promise<string> {
  const inputs = await getCostInputs(MAIN_TENDER_ID);
  const o = inputs?.offers.find((x) => x.offerId === ombrevale);
  if (!inputs || !o) throw new Error("seeded offer missing");
  const total = offerCosts(inputs.plans, inputs.fx, o.input, scenarioFactor(ZERO)).group.totalEur;
  return total ? formatMoney(total, "EUR") : "incomplete";
}

async function offerNegotiation(id: string) {
  const all = await getNegotiation(MAIN_TENDER_ID, null);
  const o = all?.find((x) => x.offerId === id);
  if (!o) throw new Error("offer missing");
  return o;
}

const auditSince = (entity: string, entityId: string, since: Date) =>
  db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.entity, entity), eq(auditLog.entityId, entityId), gte(auditLog.at, since)));

describe("seeded negotiation", () => {
  it("the pending revised figure changes no total: every group total equals the pinned figures", async () => {
    expect(await groupTotals()).toEqual({
      "Ombrevale Media Network alone": "10,379,460.39 EUR",
      "Tessaride Collective alone": "10,325,891.68 EUR",
      "Best mix (4 agencies)": "9,807,228.82 EUR",
    });
    expect(await getNegotiationCounts(MAIN_TENDER_ID)).toEqual({ awaitingReply: 1, pendingConfirmation: 1 });
  });

  it("Ombrevale: round 1 with its reply, the pending TV CPM with a preview, and no saving yet", async () => {
    const o = await offerNegotiation(ombrevale);
    expect(o.rounds.map((r) => [r.roundNo, r.loggedByName, r.replyReceivedOn !== null])).toEqual([[1, "Petra Valentová", true]]);
    expect(o.revisions).toHaveLength(1);
    expect(o.revisions[0]).toMatchObject({ offerFieldId: tvCz, status: "pending", oldValue: { amount: "90.00", currency: "CZK" }, sourceLabel: "Revised offer, round 1, p. 1" });
    expect(o.figures.hasConfirmed).toBe(false);
    expect(o.figures.current.ok && formatMoney(o.figures.current.eur, "EUR")).toBe("10,379,460.39 EUR");
    const preview = o.figures.preview;
    expect(preview?.pendingCount).toBe(1);
    expect(preview?.saving.comparable && preview.saving.savingEur.greaterThan(0)).toBe(true);
  });

  it("the seeded round requests pass the bidder-text check", async () => {
    const ctx = await getBidderTextContext(MAIN_TENDER_ID);
    const rounds = await db.select().from(negotiationRounds).where(eq(negotiationRounds.tenderId, MAIN_TENDER_ID));
    expect(rounds.map((r) => r.id).sort()).toEqual([OMBREVALE_ROUND_1_ID, TESSARIDE_ROUND_1_ID].sort());
    for (const r of rounds) expect(checkBidderText(r.requestText, [r.offerId], ctx)).toEqual([]);
  });
});

describe("confirming a revised figure", () => {
  it("writes the field as corrected with the reason, audits it, changes the total and gives a saving against the first offer", async () => {
    const before = await offerNegotiation(ombrevale);
    const previewTotal = before.figures.preview?.total;
    const since = await dbNow();
    // A CPM feeds the cost model: another role is refused and nothing changes (after PR #20); procurement confirms.
    await expect(confirmRevision(OMBREVALE_TV_CPM_REVISION_ID, tomasz)).rejects.toThrow(/Only the procurement role/);
    expect((await offerNegotiation(ombrevale)).figures.preview?.total).toEqual(previewTotal);
    expect(await confirmRevision(OMBREVALE_TV_CPM_REVISION_ID, petra)).toEqual({ changed: true });

    const [field] = await db.select().from(offerFields).where(eq(offerFields.id, tvCz));
    const reason = "Revised in round 1: Revised offer, round 1, p. 1";
    expect(field).toMatchObject({ reviewStatus: "corrected", correctionReason: reason, reviewedBy: petra.id });
    expect(field.value).toEqual({ amount: "84.50", currency: "CZK" });
    const [revision] = await db.select().from(negotiationRevisions).where(eq(negotiationRevisions.id, OMBREVALE_TV_CPM_REVISION_ID));
    expect(revision).toMatchObject({ status: "confirmed", oldValue: { amount: "90.00", currency: "CZK" }, decidedBy: petra.id });

    const fieldAudit = await auditSince("offer_field", tvCz, since);
    expect(fieldAudit.map((a) => [a.field, a.newValue, a.note]).sort()).toEqual([
      ["review_status", "corrected", reason],
      ["value", { amount: "84.50", currency: "CZK" }, reason],
    ]);
    const revisionAudit = await auditSince("negotiation_revision", OMBREVALE_TV_CPM_REVISION_ID, since);
    expect(revisionAudit.map((a) => [a.field, a.oldValue, a.newValue, a.userName])).toEqual([["status", "pending", "confirmed", petra.name]]);

    const total = await ombrevaleTotal();
    expect(total).not.toBe("10,379,460.39 EUR");
    const after = await offerNegotiation(ombrevale);
    const saving = after.figures.saving;
    if (!saving.comparable) throw new Error(saving.reason);
    expect(formatMoney(saving.firstEur, "EUR")).toBe("10,379,460.39 EUR");
    expect(formatMoney(saving.currentEur, "EUR")).toBe(total);
    expect(saving.savingEur.equals(saving.firstEur.minus(saving.currentEur))).toBe(true);
    expect(saving.savingEur.greaterThan(0)).toBe(true);
    // The preview showed what confirming did.
    expect(previewTotal?.ok && formatMoney(previewTotal.eur, "EUR")).toBe(total);
    expect(after.figures.preview).toBeNull();
    await expect(confirmRevision(OMBREVALE_TV_CPM_REVISION_ID, petra)).rejects.toThrow(/already been decided/);
  });
});

describe("logging and rejecting revised figures", () => {
  const displayCz = offerFieldId(ombrevale, "CZ", "cpm.display");

  it("logs a pending figure without touching the field, refuses a second one on the same field, and rejects only with a note", async () => {
    const [fieldBefore] = await db.select().from(offerFields).where(eq(offerFields.id, displayCz));
    const since = await dbNow();
    const { id } = await logRevision(
      { origin: { roundId: OMBREVALE_ROUND_1_ID }, offerFieldId: displayCz, value: { amount: "40.00", currency: "CZK" }, sourceKind: "note", sourceLabel: "Call with the agency" },
      petra,
    );
    const [fieldAfter] = await db.select().from(offerFields).where(eq(offerFields.id, displayCz));
    expect(fieldAfter).toEqual(fieldBefore);
    const [row] = await db.select().from(negotiationRevisions).where(eq(negotiationRevisions.id, id));
    expect(row).toMatchObject({ status: "pending", oldValue: fieldBefore.value, newValue: { amount: "40.00", currency: "CZK" }, loggedBy: petra.id });
    expect((await auditSince("negotiation_revision", id, since)).map((a) => a.field).sort()).toEqual(["new_value", "status"]);

    await expect(
      logRevision(
        { origin: { roundId: OMBREVALE_ROUND_1_ID }, offerFieldId: displayCz, value: { amount: "39.00", currency: "CZK" }, sourceKind: "note", sourceLabel: "Second call" },
        petra,
      ),
    ).rejects.toThrow("CPM: display (Czech Republic) already has a revised figure waiting for confirmation. Confirm or reject it first.");

    await expect(rejectRevision(id, "  ", petra)).rejects.toThrow(/Say why the figure is rejected/);
    expect((await db.select().from(negotiationRevisions).where(eq(negotiationRevisions.id, id)))[0].status).toBe("pending");

    expect(await rejectRevision(id, "Only valid with a longer term", petra)).toEqual({ changed: true });
    const [rejected] = await db.select().from(negotiationRevisions).where(eq(negotiationRevisions.id, id));
    expect(rejected).toMatchObject({ status: "rejected", decisionNote: "Only valid with a longer term", decidedBy: petra.id });
    expect((await db.select().from(offerFields).where(eq(offerFields.id, displayCz)))[0]).toEqual(fieldBefore);
  });

  it("refuses a field of another offer, a value of the wrong shape, and a round without a reply", async () => {
    const base = { sourceKind: "document" as const, sourceLabel: "Revised offer, p. 2" };
    await expect(
      logRevision({ ...base, origin: { roundId: OMBREVALE_ROUND_1_ID }, offerFieldId: offerFieldId(tessaride, "CZ", "cpm.tv"), value: { amount: "80.00", currency: "CZK" } }, petra),
    ).rejects.toThrow("This field is not part of that offer.");
    await expect(
      logRevision({ ...base, origin: { roundId: OMBREVALE_ROUND_1_ID }, offerFieldId: offerFieldId(ombrevale, "CZ", "cpm.ooh"), value: { amount: "cheap" } }, petra),
    ).rejects.toThrow("This value is not valid for the field.");
    await expect(
      logRevision({ ...base, origin: { roundId: TESSARIDE_ROUND_1_ID }, offerFieldId: offerFieldId(tessaride, "CZ", "retainer_monthly"), value: { amount: "200000", currency: "CZK", tiers: null } }, petra),
    ).rejects.toThrow(/Record the reply to round 1/);
  });
});

describe("rounds", () => {
  const blockedText = "Another agency quotes a commission of 4.5% in this tender. Could you match that?";

  it("refuses a request text with another bidder's figure and saves nothing", async () => {
    const roundsBefore = await db.select().from(negotiationRounds).where(eq(negotiationRounds.offerId, tessaride));
    const since = await dbNow();
    const result = await openRound(tessaride, { requestText: blockedText, requestedOn: todayInPrague() }, petra);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.blocked).toEqual([expect.stringMatching(/^“4\.5%?” is a figure from Ombrevale Media Network's offer/)]);
    expect(await db.select().from(negotiationRounds).where(eq(negotiationRounds.offerId, tessaride))).toEqual(roundsBefore);
    expect(await db.select().from(auditLog).where(and(eq(auditLog.entity, "negotiation_round"), gte(auditLog.at, since)))).toEqual([]);
  });

  it("refuses a round opened by a role other than procurement", async () => {
    await expect(openRound(ombrevale, { requestText: "Please confirm your payment terms.", requestedOn: todayInPrague() }, tomasz)).rejects.toThrow(
      "Only a user with the Procurement role can open a negotiation round.",
    );
  });

  it("opens the next round number with audit rows, then records its reply", async () => {
    const since = await dbNow();
    const today = todayInPrague();
    const result = await openRound(ombrevale, { requestText: "Please confirm your payment terms for the revised offer.", requestedOn: today }, petra);
    if (!result.ok) throw new Error(result.blocked.join(" "));
    expect(result.roundNo).toBe(2);
    expect((await auditSince("negotiation_round", result.id, since)).map((a) => [a.field, a.note]).sort()).toEqual([
      ["request_text", "Round 2"],
      ["requested_on", "Round 2"],
    ]);
    expect(await getNegotiationCounts(MAIN_TENDER_ID)).toMatchObject({ awaitingReply: 2 });

    await expect(recordReply(result.id, "2000-01-01", petra)).rejects.toThrow("The reply cannot be dated before the request.");
    expect(await recordReply(result.id, today, petra)).toEqual({ changed: true });
    const replyAudit = await auditSince("negotiation_round", result.id, since);
    expect(replyAudit.find((a) => a.field === "reply_received_on")?.newValue).toBe(today);
    expect(await getNegotiationCounts(MAIN_TENDER_ID)).toMatchObject({ awaitingReply: 1 });
  });
});
