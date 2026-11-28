import { and, asc, eq, gte } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { addParticipant, AuctionInputError, closeAuction, createAuction, recordRound } from "@/db/mutations/auction";
import { getAdmittedAgencies, getAuction, isSampleTender } from "@/db/queries/auction";
import { auditLog } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { formatMoney, formatPct } from "@/domain/calc";
import { bidField } from "@/domain/auction";
import { todayInPrague } from "@/lib/today";
import { AUCTION_AGENCIES, AUCTION_ID, AUCTION_TENDER_ID } from "../../seed/data/auction";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { resetDemo } from "../../seed/reset";
import { dbNow } from "../support/db-clock";

// E-auction log (slice 12) on the Neon "test" branch. The demo reset before and after removes what this adds.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const user = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role };
};
const petra = user("petra");
const ana = user("ana");

beforeAll(() => resetDemo(urls.direct));
afterAll(() => resetDemo(urls.direct));

/** The input error a call is rejected with. */
async function inputErrors(call: Promise<unknown>): Promise<Record<string, string>> {
  try {
    await call;
  } catch (error) {
    if (error instanceof AuctionInputError) return error.errors;
    throw error;
  }
  throw new Error("expected the call to be rejected");
}

describe("seeded sample auction", () => {
  it("saves exactly 140,000.00 CZK = 5,600.00 EUR, 5.88% of the lowest opening bid", async () => {
    const a = await getAuction(AUCTION_TENDER_ID);
    if (!a?.savings || !a.savingsEur) throw new Error("seeded auction savings missing");
    expect(a.status).toBe("closed");
    expect(a.rounds).toEqual([1, 2, 3]);
    expect(a.participants.map((p) => p.name)).toEqual(["Haldrimore Productions", "Quenthaven Outdoor", "Vesperlund Print & Build"]);
    expect(formatMoney(a.savings.lowestOpening, a.currency)).toBe("2,380,000.00 CZK");
    expect(formatMoney(a.savings.lowestFinal, a.currency)).toBe("2,240,000.00 CZK");
    expect(formatMoney(a.savings.savingAmount, a.currency)).toBe("140,000.00 CZK");
    expect(formatMoney(a.savingsEur.saving.eur, "EUR")).toBe("5,600.00 EUR");
    expect(a.savingsEur.saving.formula).toBe("140,000.00 CZK / 25.00 CZK per EUR = 5,600.00 EUR");
    expect(formatPct(a.savings.savingPct, 2)).toBe("5.88%");
    const name = (id: string) => a.participants.find((p) => p.id === id)?.name;
    expect(name(a.savings.lowestOpeningParticipantId)).toBe("Vesperlund Print & Build");
    expect(name(a.savings.lowestFinalParticipantId)).toBe("Haldrimore Productions");
    expect(a.savings.tieNote).toBeNull();
    expect(a.lowestPerRound[2]?.amount.toFixed(2)).toBe("2290000.00");
  });

  it("is on a sample tender, and the main tender is not", async () => {
    expect(await isSampleTender(AUCTION_TENDER_ID)).toBe(true);
    expect(await isSampleTender(MAIN_TENDER_ID)).toBe(false);
  });

  it("is read-only once closed", async () => {
    const a = await getAuction(AUCTION_TENDER_ID);
    if (!a) throw new Error("seeded auction missing");
    await expect(recordRound(AUCTION_ID, 4, [{ participantId: a.participants[0].id, amount: "2200000.00" }], petra)).rejects.toThrow(/closed: it is read-only/);
    await expect(closeAuction(AUCTION_ID, petra)).rejects.toThrow(/closed/);
  });
});

describe("recording an auction on the main tender", () => {
  it("refuses a user without the procurement role", async () => {
    await expect(createAuction(MAIN_TENDER_ID, { lot: "Media buying", currency: "CZK", heldOn: todayInPrague() }, ana)).rejects.toThrow(/procurement role/);
    expect(await getAuction(MAIN_TENDER_ID)).toBeNull();
  });

  it("records rounds, enforces the rules, closes, and audits every change", async () => {
    const since = await dbNow();
    const { id } = await createAuction(MAIN_TENDER_ID, { lot: "Media buying, Czech Republic", currency: "CZK", heldOn: todayInPrague() }, petra);
    await expect(createAuction(MAIN_TENDER_ID, { lot: "Again", currency: "CZK", heldOn: todayInPrague() }, petra)).rejects.toThrow(/already has an auction/);

    // Only admitted bidders (agencies with an offer in this tender) can take part.
    await expect(addParticipant(id, AUCTION_AGENCIES[0].id, petra)).rejects.toThrow(/offer in this tender/);
    const admitted = await getAdmittedAgencies(MAIN_TENDER_ID);
    expect(admitted.length).toBeGreaterThanOrEqual(2);
    const [first, second] = admitted;
    const p1 = (await addParticipant(id, first.id, petra)).id;
    const p2 = (await addParticipant(id, second.id, petra)).id;
    await expect(addParticipant(id, first.id, petra)).rejects.toThrow(/already takes part/);
    await expect(addParticipant(id, second.id, ana)).rejects.toThrow(/procurement role/);

    // Closing needs a round with two or more participants; round n needs round n−1.
    await expect(closeAuction(id, petra)).rejects.toThrow(/two or more participants/);
    await expect(recordRound(id, 2, [{ participantId: p1, amount: "100.00" }], petra)).rejects.toThrow(/round 2 needs round 1/);
    expect(await recordRound(id, 1, [{ participantId: p1, amount: "1000000.00" }], petra)).toEqual({ changed: true });
    await expect(closeAuction(id, petra)).rejects.toThrow(/two or more participants/);

    // Amounts > 0 with up to 2 decimals.
    expect(await inputErrors(recordRound(id, 1, [{ participantId: p1, amount: "1000.005" }], petra))).toHaveProperty(bidField(p1, "amount"));
    expect(await inputErrors(recordRound(id, 1, [{ participantId: p1, amount: "0" }], petra))).toHaveProperty(bidField(p1, "amount"));

    // The latest round can be recorded again, with both participants.
    expect(await recordRound(id, 1, [{ participantId: p1, amount: "1000000.00" }, { participantId: p2, amount: "980000.00" }], petra)).toEqual({ changed: true });

    // A bid higher than the participant's previous bid needs a note.
    const higher = [{ participantId: p1, amount: "1005000.00" }, { participantId: p2, amount: "950000.00" }];
    const errors = await inputErrors(recordRound(id, 2, higher, petra));
    expect(errors[bidField(p1, "note")]).toBe(`${first.name} bid more than its previous bid (1,000,000.00 CZK). Add a note saying why.`);
    expect((await getAuction(MAIN_TENDER_ID))?.rounds).toEqual([1]);
    expect(await recordRound(id, 2, [{ ...higher[0], note: "Corrected a typing error in the tool" }, higher[1]], petra)).toEqual({ changed: true });

    const a = await getAuction(MAIN_TENDER_ID);
    expect(a?.status).toBe("draft");
    expect(a?.savings?.lowestOpening.toFixed(2)).toBe("980000.00");
    expect(a?.savings?.lowestFinal.toFixed(2)).toBe("950000.00");
    expect(a?.savings?.savingAmount.toFixed(2)).toBe("30000.00");
    expect(a?.savingsEur?.saving.formula).toMatch(/^30,000\.00 CZK \/ [\d.,]+ CZK per EUR = [\d.,]+ EUR$/);

    await expect(closeAuction(id, ana)).rejects.toThrow(/procurement role/);
    expect(await closeAuction(id, petra)).toEqual({ changed: true });
    await expect(recordRound(id, 3, [{ participantId: p1, amount: "900000.00" }], petra)).rejects.toThrow(/read-only/);
    await expect(addParticipant(id, admitted[2]?.id ?? first.id, petra)).rejects.toThrow(/read-only/);
    const closed = await getAuction(MAIN_TENDER_ID);
    expect(closed?.status).toBe("closed");
    expect(closed?.closedByName).toBe(petra.name);

    const rows = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entity, "auction"), eq(auditLog.entityId, id), gte(auditLog.at, since)))
      // Without an order Postgres may return the two status rows either way round.
      .orderBy(asc(auditLog.at));
    expect(rows.every((r) => r.tenderId === MAIN_TENDER_ID && r.userId === petra.id)).toBe(true);
    const fields = (f: string) => rows.filter((r) => r.field === f);
    expect(fields("lot").map((r) => r.newValue)).toEqual(["Media buying, Czech Republic"]);
    expect(fields("currency").map((r) => r.newValue)).toEqual(["CZK"]);
    expect(fields("held_on").map((r) => r.newValue)).toEqual([todayInPrague()]);
    expect(fields("participant").map((r) => r.newValue).sort()).toEqual([first.name, second.name].sort());
    expect(fields("status").map((r) => [r.oldValue, r.newValue])).toEqual([
      [null, "draft"],
      ["draft", "closed"],
    ]);
    // Round 1 first with one bid, then again with two (only the new bid is a change), then round 2 with two bids.
    expect(fields("bid").map((r) => [r.note, r.oldValue, r.newValue])).toEqual(
      expect.arrayContaining([
        [`round 1, ${first.name}`, null, "1000000.00"],
        [`round 1, ${second.name}`, null, "980000.00"],
        [`round 2, ${first.name}`, null, "1005000.00 (note: Corrected a typing error in the tool)"],
        [`round 2, ${second.name}`, null, "950000.00"],
      ]),
    );
    expect(fields("bid")).toHaveLength(4);
  });
});
