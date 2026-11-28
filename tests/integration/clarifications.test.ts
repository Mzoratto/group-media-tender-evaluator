import { and, eq, gte } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { addClarification, recordAnswer } from "@/db/mutations/clarifications";
import { getBidderTextContext } from "@/db/queries/bidder-text";
import { getAskPrefill, getClarificationCounts, getClarificationLog } from "@/db/queries/clarifications";
import { getMemo } from "@/db/queries/memo";
import { auditLog, clarificationRecipients, clarifications, negotiationRevisions, negotiationRounds } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { checkBidderText } from "@/domain/bidder-text";
import { formatCalendarDate } from "@/domain/calc";
import { todayInPrague } from "@/lib/today";
import { SEED_CLARIFICATION_IDS } from "../../seed/data/clarifications";
import { offerFieldId, offerId } from "../../seed/data/offers";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { resetDemo } from "../../seed/reset";
import { dbNow } from "../support/db-clock";

// Clarifications log (slice 12) on the Neon "test" branch. The demo reset before and after removes what this adds.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const user = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role };
};
const petra = user("petra");
const laura = user("laura");
const ana = user("ana");
const ALL_OFFERS = ["ombrevale", "tessaride", "wrzosmark", "oltenvia"].map(offerId);
const tessaridePayment = offerFieldId(offerId("tessaride"), null, "payment_days");

beforeAll(() => resetDemo(urls.direct));
afterAll(() => resetDemo(urls.direct));

const today = () => todayInPrague();
const recipientsOf = (id: string) => db.select().from(clarificationRecipients).where(eq(clarificationRecipients.clarificationId, id));
const rowOf = async (id: string) => (await db.select().from(clarifications).where(eq(clarifications.id, id)))[0];
const auditOf = (id: string) => db.select().from(auditLog).where(and(eq(auditLog.entity, "clarification"), eq(auditLog.entityId, id)));

async function newBidderQuestion(topic: "commercial" | "legal") {
  return addClarification(
    { tenderId: MAIN_TENDER_ID, kind: "bidder_question", offerId: null, topic, question: "May the plan use a second ad server?", askedOn: today(), fieldKey: null, countryCode: null },
    petra,
  );
}

describe("seeded log", () => {
  it("holds three entries, numbered by asked date, two of them waiting", async () => {
    const log = await getClarificationLog(MAIN_TENDER_ID);
    expect(log.map((c) => [c.ref, c.id, c.kind, c.topic, c.answer === null])).toEqual([
      ["C-01", SEED_CLARIFICATION_IDS.costBasis, "bidder_question", "commercial", false],
      ["C-02", SEED_CLARIFICATION_IDS.tessaridePayment, "request_to_bidder", "commercial", true],
      ["C-03", SEED_CLARIFICATION_IDS.liveSports, "bidder_question", "legal", true],
    ]);
    expect(await getClarificationCounts(MAIN_TENDER_ID)).toEqual({ total: 3, unanswered: 2 });
    expect(log[0].recipients.map((r) => r.offerId).sort()).toEqual([...ALL_OFFERS].sort());
    expect(log[0].recipients.every((r) => r.sentOn === log[0].answeredOn)).toBe(true);
    expect(log[0].answeredByName).toBe(petra.name);
    // A bidder question's asker is stored but never returned for display.
    expect([log[0].agencyName, log[2].agencyName]).toEqual([null, null]);
    expect((await rowOf(SEED_CLARIFICATION_IDS.costBasis)).offerId).toBe(offerId("wrzosmark"));
    expect(log[1]).toMatchObject({ agencyName: "Tessaride Collective", fieldKey: "payment_days", countryCode: null });
    expect(log[1].recipients).toEqual([{ offerId: offerId("tessaride"), sentOn: log[1].askedOn }]);
  });

  it("seeded texts pass the bidder-text check: the answer with nobody's data, the request with Tessaride's own", async () => {
    const ctx = await getBidderTextContext(MAIN_TENDER_ID);
    const log = await getClarificationLog(MAIN_TENDER_ID);
    expect(checkBidderText(log[0].answer ?? "", [], ctx)).toEqual([]);
    expect(checkBidderText(log[1].question, [offerId("tessaride")], ctx)).toEqual([]);
  });
});

describe("answering a bidder question", () => {
  it("records the answer as sent to every offer in the tender on the answer date, audited", async () => {
    const { id } = await newBidderQuestion("commercial");
    const since = await dbNow();
    const answer = "Yes. Name the second ad server in the offer and list its cost separately.";
    expect(await recordAnswer({ clarificationId: id, answer, answeredOn: today() }, petra)).toEqual({ recipients: 4 });
    const recipients = await recipientsOf(id);
    expect(recipients.map((r) => r.offerId).sort()).toEqual([...ALL_OFFERS].sort());
    expect(recipients.every((r) => r.sentOn === today())).toBe(true);
    expect(await rowOf(id)).toMatchObject({ answer, answeredBy: petra.id, answeredOn: today() });
    const audit = await db.select().from(auditLog).where(and(eq(auditLog.entityId, id), gte(auditLog.at, since)));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity: "clarification", field: "answer", newValue: answer, userName: petra.name, tenderId: MAIN_TENDER_ID });
    expect((await auditOf(id)).map((a) => a.field).sort()).toEqual(["answer", "created", "question"]);
    await expect(recordAnswer({ clarificationId: id, answer: "Again.", answeredOn: today() }, petra)).rejects.toThrow(/already has an answer/);
  });

  it("refuses an answer holding another bidder's figure, with the message, and saves nothing", async () => {
    const { id } = await newBidderQuestion("commercial");
    const since = await dbNow();
    // 230000 is Tessaride's monthly retainer in Czechia: an answer to every bidder may not hold it.
    await expect(
      recordAnswer({ clarificationId: id, answer: "A retainer of 230000 CZK a month is acceptable.", answeredOn: today() }, petra),
    ).rejects.toThrow("“230000” is a figure from Tessaride Collective's offer");
    expect(await rowOf(id)).toMatchObject({ answer: null, answeredBy: null, answeredOn: null });
    expect(await recipientsOf(id)).toEqual([]);
    expect(await db.select().from(auditLog).where(and(eq(auditLog.entityId, id), gte(auditLog.at, since)))).toEqual([]);
  });

  it("refuses a legal answer from any role but Legal; Legal records it", async () => {
    for (const actor of [petra, ana]) {
      await expect(
        recordAnswer({ clarificationId: SEED_CLARIFICATION_IDS.liveSports, answer: "Legal will reply.", answeredOn: today() }, actor),
      ).rejects.toThrow(/Only the Legal role/);
    }
    expect(await rowOf(SEED_CLARIFICATION_IDS.liveSports)).toMatchObject({ answer: null });
    expect(await recipientsOf(SEED_CLARIFICATION_IDS.liveSports)).toEqual([]);
    const { id } = await newBidderQuestion("legal");
    await recordAnswer({ clarificationId: id, answer: "Legal has reviewed this; the plan stays as briefed.", answeredOn: today() }, laura);
    expect(await rowOf(id)).toMatchObject({ answeredBy: laura.id });
    expect(await recipientsOf(id)).toHaveLength(4);
  });
});

describe("requests to one bidder", () => {
  it("go to that bidder only, on the day sent; the reply is recorded without any recipients added", async () => {
    const { id } = await addClarification(
      {
        tenderId: MAIN_TENDER_ID,
        kind: "request_to_bidder",
        offerId: offerId("wrzosmark"),
        topic: "commercial",
        question: "Please confirm your annual fixed fee covers reporting.",
        askedOn: today(),
        fieldKey: null,
        countryCode: null,
      },
      petra,
    );
    expect(await recipientsOf(id)).toEqual([{ clarificationId: id, offerId: offerId("wrzosmark"), sentOn: today() }]);
    expect((await auditOf(id)).find((a) => a.field === "created")).toMatchObject({ newValue: "Request to a bidder: Wrzosmark Media", note: "Commercial" });
    await recordAnswer({ clarificationId: id, answer: "Confirmed: reporting is included.", answeredOn: today() }, petra);
    expect(await recipientsOf(id)).toHaveLength(1);
  });

  it("refuse another bidder's name or figure in the question, and only procurement logs them", async () => {
    const before = await getClarificationCounts(MAIN_TENDER_ID);
    const ask = (to: string, question: string, fieldKey: string | null = null) =>
      addClarification(
        { tenderId: MAIN_TENDER_ID, kind: "request_to_bidder", offerId: offerId(to), topic: "commercial", question, askedOn: today(), fieldKey, countryCode: null },
        petra,
      );
    await expect(ask("tessaride", "Ombrevale states its terms; please state yours.", "payment_days")).rejects.toThrow(
      "“Ombrevale” names another bidder, Ombrevale Media Network.",
    );
    // 230000 is Tessaride's monthly retainer in Czechia: Wrzosmark may not see it.
    await expect(ask("wrzosmark", "Can you match a retainer of 230000 CZK a month?")).rejects.toThrow("“230000” is a figure from Tessaride Collective's offer");
    await expect(
      addClarification(
        { tenderId: MAIN_TENDER_ID, kind: "request_to_bidder", offerId: offerId("tessaride"), topic: "commercial", question: "Please state your payment terms.", askedOn: today(), fieldKey: null, countryCode: null },
        laura,
      ),
    ).rejects.toThrow(/Only the procurement role/);
    expect(await getClarificationCounts(MAIN_TENDER_ID)).toEqual(before);
  });

  it("prefills a not-stated field with a question that passes the check for that bidder", async () => {
    const prefill = await getAskPrefill(MAIN_TENDER_ID, tessaridePayment);
    expect(prefill).toMatchObject({ offerId: offerId("tessaride"), agencyName: "Tessaride Collective", fieldKey: "payment_days", countryCode: null });
    expect(prefill?.question).toBe("Please state your payment terms for your offer as a whole.");
    expect(checkBidderText(prefill?.question ?? "", [offerId("tessaride")], await getBidderTextContext(MAIN_TENDER_ID))).toEqual([]);
    expect(await getAskPrefill(MAIN_TENDER_ID, "00000000-0000-0000-0000-000000000000")).toBeNull();
    // A stated field is not prefilled as "not stated".
    expect(await getAskPrefill(MAIN_TENDER_ID, offerFieldId(offerId("tessaride"), "CZ", "retainer_monthly"))).toBeNull();
  });
});

describe("memo", () => {
  it("links each open question to its clarification, else offers the request form only for a field not stated", async () => {
    const memo = await getMemo(MAIN_TENDER_ID);
    if (!memo) throw new Error("memo missing");
    expect(memo.openQuestionLinks).toHaveLength(memo.memo.openQuestions.length);
    const i = memo.memo.openQuestions.findIndex((q) => q.agencyName === "Tessaride Collective" && q.text === "Payment terms: not stated in the offer.");
    expect(memo.openQuestionLinks[i]).toEqual({ offerFieldId: tessaridePayment, notStated: true, clarification: { id: SEED_CLARIFICATION_IDS.tessaridePayment, ref: "C-02" } });
    const others = memo.openQuestionLinks.filter((_, j) => j !== i);
    expect(others.every((l) => l.clarification === null && /^[0-9a-f-]{36}$/.test(l.offerFieldId))).toBe(true);
    // Only "not stated" questions may be asked as new requests; tier-mode and quote questions get no prefill.
    memo.openQuestionLinks.forEach((l, j) => expect(l.notStated).toBe(memo.memo.openQuestions[j].text.endsWith(": not stated in the offer.")));
    for (const l of memo.openQuestionLinks.filter((x) => !x.notStated)) expect(await getAskPrefill(MAIN_TENDER_ID, l.offerFieldId)).toBeNull();
    // The memo's own open questions keep their shape.
    expect(memo.memo.openQuestions.every((q) => Object.keys(q).sort().join() === "agencyName,text")).toBe(true);
  });

  it("keeps the seeded memo and its hash: clarifications and their links sit outside it", async () => {
    const before = await getMemo(MAIN_TENDER_ID);
    expect(before && "figuresUsed" in before.memo).toBe(false);
    await db.delete(clarifications).where(eq(clarifications.tenderId, MAIN_TENDER_ID));
    const after = await getMemo(MAIN_TENDER_ID);
    expect(after?.hash).toBe(before?.hash);
    expect(after?.openQuestionLinks.every((l) => l.clarification === null)).toBe(true);
    await resetDemo(urls.direct);
  });

  it("says where each offer's figures come from once a revision is confirmed", async () => {
    const decidedAt = new Date();
    const [round] = await db
      .insert(negotiationRounds)
      // Round 9: above any seeded round of this offer.
      .values({ tenderId: MAIN_TENDER_ID, offerId: offerId("ombrevale"), roundNo: 9, requestedOn: today(), requestText: "Please revise your offer.", loggedBy: petra.id })
      .returning({ id: negotiationRounds.id });
    const confirmed = { sourceKind: "note", sourceLabel: "Test note", status: "confirmed", loggedBy: petra.id, decidedBy: petra.id, decidedAt, newValue: 45 } as const;
    await db.insert(negotiationRevisions).values([
      { ...confirmed, roundId: round.id, offerFieldId: offerFieldId(offerId("ombrevale"), null, "payment_days") },
      { ...confirmed, clarificationId: SEED_CLARIFICATION_IDS.tessaridePayment, offerFieldId: tessaridePayment },
    ]);
    const on = formatCalendarDate(todayInPrague(decidedAt));
    expect((await getMemo(MAIN_TENDER_ID))?.memo.figuresUsed).toEqual([
      `Ombrevale Media Network: Revised in round 9, confirmed ${on}.`,
      `Tessaride Collective: From the reply to clarification C-02, confirmed ${on}.`,
      "Wrzosmark Media: First offer.",
      "Oltenvia Media: First offer.",
    ]);
  });
});
