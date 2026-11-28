import { and, eq, gte } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { resolveSuggestion, submitScore } from "@/db/mutations/scoring";
import { getScoring, scoreOfScenario } from "@/db/queries/scoring";
import { getCostInputs } from "@/db/queries/tenders";
import { auditLog, scores } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { awardScenarios, dec } from "@/domain/calc";
import { scenarioOffers } from "@/lib/tender-costs";
import { seedDatabase } from "../../seed/seed";
import { offerId } from "../../seed/data/offers";
import { criterionId } from "../../seed/data/scores";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { seedUuid } from "../../seed/ids";
import { dbNow } from "../support/db-clock";

// Runs on the Neon "test" branch; re-seeds afterwards (which also removes scores made from the seeded suggestion).
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const user = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role };
};
const ana = user("ana");
const martin = user("martin");
const laura = user("laura");
const suggestionId = seedUuid("suggestion:tessaride:strategy");
const strategy = criterionId(MAIN_TENDER_ID, "strategy");
const tessaride = offerId("tessaride");

afterAll(async () => {
  await seedDatabase(urls.direct);
});

async function tessarideStrategy() {
  const scoring = await getScoring(MAIN_TENDER_ID);
  return scoring?.offers.find((o) => o.offerId === tessaride)?.hand[strategy];
}

describe("seeded scoring", () => {
  it("has five criteria weighing 100 and exactly one price formula", async () => {
    const scoring = await getScoring(MAIN_TENDER_ID);
    expect(scoring?.criteria.map((c) => [c.name, c.weight])).toEqual([
      ["Price", 40],
      ["Commercial terms", 10],
      ["Strategic & media approach", 20],
      ["Team & local market expertise", 15],
      ["Data, tools & reporting", 15],
    ]);
    expect(scoring?.criteria.filter((c) => c.method === "price_formula")).toHaveLength(1);
  });

  it("has one pending suggestion that does not count", async () => {
    const cell = await tessarideStrategy();
    expect(cell?.suggestion).toMatchObject({ status: "pending", suggestedScore: 4, sourceLabel: "saved (hand-prepared)" });
    expect(cell?.aggregate).toEqual({ mean: dec("4"), spread: 0, n: 2 });
  });

  it("gives the cheapest complete offer in a country a price score of 5", async () => {
    const scoring = await getScoring(MAIN_TENDER_ID);
    // Expected-scenario best mix: Ombrevale wins CZ, Wrzosmark PL, Oltenvia RO.
    const price = (agency: string, c: string) => scoring?.offers.find((o) => o.offerId === offerId(agency))?.perCountry[c].price.score?.toString();
    expect(price("ombrevale", "CZ")).toBe("5");
    expect(price("wrzosmark", "PL")).toBe("5");
    expect(price("oltenvia", "RO")).toBe("5");
    expect(Number(price("tessaride", "CZ"))).toBeLessThan(5);
  });

  it("computes a weighted score for every offer and country, and scenario scores for both networks and the best mix", async () => {
    const scoring = await getScoring(MAIN_TENDER_ID);
    const inputs = await getCostInputs(MAIN_TENDER_ID);
    if (!scoring || !inputs) throw new Error("missing");
    for (const o of scoring.offers) for (const c of o.countries) expect(o.perCountry[c].weighted.value, `${o.agencyName} ${c}`).not.toBeNull();
    const results = awardScenarios(scenarioOffers(inputs, dec("1")), inputs.countries, inputs.tender.coordinationCostEur);
    expect(results.map((r) => r.kind)).toEqual(["network_alone", "network_alone", "best_mix"]);
    for (const r of results) expect(scoreOfScenario(r, scoring), r.label).not.toBeNull();
  });

  it("pins the seeded scores (Ombrevale CZ checked by hand: 40 + 4 + 17.33 + 11 + 13 = 85.33)", async () => {
    const scoring = await getScoring(MAIN_TENDER_ID);
    const inputs = await getCostInputs(MAIN_TENDER_ID);
    if (!scoring || !inputs) throw new Error("missing");
    const overall = Object.fromEntries(scoring.offers.map((o) => [o.agencyName, o.overall?.toFixed(2)]));
    expect(overall).toEqual({
      "Ombrevale Media Network": "83.21",
      "Tessaride Collective": "83.02",
      "Wrzosmark Media": "78.33",
      "Oltenvia Media": "81.33",
    });
    expect(scoring.offers.find((o) => o.offerId === offerId("ombrevale"))?.perCountry.CZ.weighted.value?.toFixed(2)).toBe("85.33");
    const results = awardScenarios(scenarioOffers(inputs, dec("1")), inputs.countries, inputs.tender.coordinationCostEur);
    expect(results.map((r) => scoreOfScenario(r, scoring)?.toFixed(2))).toEqual(["83.21", "83.02", "82.51"]);
  });
});

describe("resolveSuggestion", () => {
  it("needs a comment", async () => {
    await expect(resolveSuggestion({ tenderId: MAIN_TENDER_ID, suggestionId, mode: "accept", score: "", comment: "" }, ana)).rejects.toThrow(/comment/);
    expect((await tessarideStrategy())?.suggestion?.status).toBe("pending");
  });

  it("accepting makes the suggestion Ana's score, counts it, and audits suggestion and final value", async () => {
    const since = await dbNow();
    await resolveSuggestion({ tenderId: MAIN_TENDER_ID, suggestionId, mode: "accept", score: "", comment: "Agree: hub model fits the brief." }, ana);
    const cell = await tessarideStrategy();
    expect(cell?.suggestion).toMatchObject({ status: "accepted", finalScore: 4, resolvedByName: ana.name });
    expect(cell?.aggregate?.n).toBe(3);
    expect(cell?.entries.find((e) => e.scorerId === ana.id)).toMatchObject({ score: 4, fromSuggestion: true });
    const rows = await db.select().from(auditLog).where(and(eq(auditLog.entity, "score_suggestion"), gte(auditLog.at, since)));
    expect(rows[0]).toMatchObject({ newValue: { status: "accepted", final: 4 }, note: "Suggested 4, final 4: Agree: hub model fits the brief." });
  });

  it("can be resolved only once", async () => {
    await expect(resolveSuggestion({ tenderId: MAIN_TENDER_ID, suggestionId, mode: "change", score: "2", comment: "Second thoughts here." }, martin)).rejects.toThrow(
      /already been resolved/,
    );
  });

  it("changing records both the suggested and the final value", async () => {
    await seedDatabase(urls.direct);
    expect((await tessarideStrategy())?.aggregate?.n).toBe(2);
    await resolveSuggestion({ tenderId: MAIN_TENDER_ID, suggestionId, mode: "change", score: "3", comment: "Channel mix per market is too thin." }, ana);
    const cell = await tessarideStrategy();
    expect(cell?.suggestion).toMatchObject({ status: "changed", suggestedScore: 4, finalScore: 3 });
    expect(cell?.entries.find((e) => e.scorerId === ana.id)?.score).toBe(3);
  });
});

describe("submitScore", () => {
  it("updates a person's own score with old and new value in the audit log", async () => {
    const team = criterionId(MAIN_TENDER_ID, "team");
    const since = await dbNow();
    await submitScore({ tenderId: MAIN_TENDER_ID, offerId: tessaride, criterionId: team, score: "5", comment: "Local buyers impressed in the pitch." }, ana);
    const [row] = await db.select().from(auditLog).where(and(eq(auditLog.entity, "score"), gte(auditLog.at, since)));
    expect(row).toMatchObject({ field: "score", oldValue: 4, newValue: 5, userName: ana.name });
  });

  it("refuses scores from the Legal role, scores outside 1-5, and the price criterion", async () => {
    const team = criterionId(MAIN_TENDER_ID, "team");
    await expect(submitScore({ tenderId: MAIN_TENDER_ID, offerId: tessaride, criterionId: team, score: "4", comment: "Looks fine to me." }, laura)).rejects.toThrow(/Legal role/);
    await expect(submitScore({ tenderId: MAIN_TENDER_ID, offerId: tessaride, criterionId: team, score: "7", comment: "Looks fine to me." }, martin)).rejects.toThrow(/1 to 5/);
    await expect(
      submitScore({ tenderId: MAIN_TENDER_ID, offerId: tessaride, criterionId: criterionId(MAIN_TENDER_ID, "price"), score: "4", comment: "Looks fine to me." }, martin),
    ).rejects.toThrow(/calculated/);
    expect(await db.select().from(scores).where(eq(scores.scorerId, martin.id))).toEqual([]);
  });
});
