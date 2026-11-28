import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { type Actor } from "@/db/audit";
import { CRITERIA_LOCK_MESSAGE, lockScores, unlockScores } from "@/db/mutations/blind-scoring";
import { createTender, updateTender } from "@/db/mutations/tender-setup";
import { getBenchmarkRecords } from "@/db/queries/benchmarks";
import { getCostInputs } from "@/db/queries/tenders";
import { getNewTenderDefaults, getTenderSetup } from "@/db/queries/tender-setup";
import { agencies, auditLog, criteria, offerFields, offers, scores, tenderFxRates, tenderReferenceCpms, tenders } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { referenceCpmSnapshot } from "@/domain/reference-cpm";
import { readTenderForm, validateTenderInput, type TenderInput } from "@/domain/tender-input";
import { STANDARD_CRITERIA } from "@/domain/criteria-template";
import { SEED_USERS } from "../../seed/data/users";

// Slice 08 on the Neon "test" branch; removes the tenders it creates (and their audit rows).
resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });

const petra = SEED_USERS.find((u) => u.key === "petra");
if (!petra) throw new Error("seed user missing");
const actor: Actor = { id: petra.id, name: petra.name };
const TODAY = "2026-11-28";
const created: string[] = [];

afterAll(async () => {
  if (created.length === 0) return;
  await db.delete(auditLog).where(inArray(auditLog.tenderId, created));
  await db.delete(tenders).where(inArray(tenders.id, created));
});

/** The form as a buyer submits it: Czech Republic, Slovakia and Poland, with a sample flag slipped in. */
function submittedForm(reference: string): FormData {
  const form = new FormData();
  const set = (k: string, v: string) => form.set(k, v);
  set("reference", reference);
  set("title", "Integration test tender for three countries");
  set("type", "rfq");
  set("category", "media_buying");
  set("contractMonths", "12");
  set("paymentDays", "60");
  set("noticeDays", "90");
  set("auditRights", "yes");
  set("baselineEur", "2500000");
  set("baselineLabel", "2026 contracted rates applied to the 2027 plan");
  set("criteriaFixedOn", TODAY);
  set("isSample", "true");
  for (const [code, budget] of [
    ["CZ", "20000000"],
    ["SK", "800000"],
    ["PL", "4000000"],
  ]) {
    form.append("countries", code);
    set(`budget.${code}`, budget);
    for (const [ch, pct] of Object.entries({ tv: "40", online_video: "20", display: "10", paid_social: "20", ooh: "10" })) set(`split.${code}.${ch}`, pct);
  }
  for (const [cur, rate] of [
    ["CZK", "25"],
    ["PLN", "4.3"],
  ]) {
    set(`fx.${cur}.rate`, rate);
    set(`fx.${cur}.date`, TODAY);
    set(`fx.${cur}.source`, "Fictional demo rate");
  }
  STANDARD_CRITERIA.forEach((c, i) => {
    set(`criteria.${i}.id`, "");
    set(`criteria.${i}.name`, c.name);
    set(`criteria.${i}.description`, c.description);
    set(`criteria.${i}.kind`, c.kind);
    set(`criteria.${i}.method`, c.method);
    set(`criteria.${i}.weight`, String(c.weight));
  });
  return form;
}

function input(reference: string): TenderInput {
  const parsed = validateTenderInput(readTenderForm(submittedForm(reference)), TODAY);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
}

async function create(reference: string): Promise<string> {
  const outcome = await createTender(input(reference), actor, TODAY);
  if (!outcome.ok) throw new Error(JSON.stringify(outcome));
  created.push(outcome.tenderId);
  return outcome.tenderId;
}

describe("createTender", () => {
  it("creates a real (never sample) tender, open for offers, with its plan, rates, criteria and one audit row", async () => {
    const id = await create("DEMO-2099-01");
    const [t] = await db.select().from(tenders).where(eq(tenders.id, id));
    expect(t).toMatchObject({ reference: "DEMO-2099-01", type: "rfq", status: "open", isSample: false, requestedPaymentDays: 60, savingsBaselineEur: "2500000.00" });

    const inputs = await getCostInputs(id);
    expect(inputs?.countries).toEqual(["CZ", "SK", "PL"]);
    expect(inputs?.plans.CZ.budget.toFixed(2)).toBe("20000000.00");
    const fx = await db.select().from(tenderFxRates).where(eq(tenderFxRates.tenderId, id));
    expect(fx.map((r) => [r.currency, r.ratePerEur]).sort()).toEqual([
      ["CZK", "25.000000"],
      ["EUR", "1.000000"],
      ["PLN", "4.300000"],
    ]);
    const crit = await db.select().from(criteria).where(eq(criteria.tenderId, id));
    expect(crit.map((c) => c.weight).reduce((a, b) => a + b, 0)).toBe(100);
    expect(crit.every((c) => c.fixedOn === TODAY)).toBe(true);

    const audit = await db.select().from(auditLog).where(eq(auditLog.tenderId, id));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity: "tender", field: "created", userId: actor.id });
  });

  it("takes the reference CPM snapshot from the benchmark records dated before the tender (D3)", async () => {
    const id = await create("DEMO-2099-02");
    const rows = await db.select().from(tenderReferenceCpms).where(eq(tenderReferenceCpms.tenderId, id));
    expect(rows).toHaveLength(15);
    const expected = referenceCpmSnapshot(
      (await getBenchmarkRecords()).filter((r) => r.metric === "cpm"),
      ["CZ", "SK", "PL"],
      TODAY,
    );
    for (const e of expected) expect(rows.find((r) => r.countryCode === e.countryCode && r.channel === e.channel)).toMatchObject({ cpmLocal: e.cpmLocal, sampleSize: e.sampleSize });
    // The seeded database has at least three records for every pair: nothing insufficient here (the rule itself is unit-tested).
    expect(rows.every((r) => r.cpmLocal !== null)).toBe(true);
  });

  it("refuses a reference another tender uses, and writes nothing", async () => {
    const outcome = await createTender({ ...input("DEMO-2027-01") }, actor, TODAY);
    expect(outcome).toEqual({ ok: false, errors: { reference: "DEMO-2027-01 is already used by another tender." } });
    expect(await db.select().from(tenders).where(eq(tenders.title, "Integration test tender for three countries"))).toHaveLength(created.length);
  });
});

describe("updateTender", () => {
  it("audits a budget change and the cost inputs follow it; a criteria change re-dates the criteria (D50)", async () => {
    const id = await create("DEMO-2099-03");
    const before = await getCostInputs(id);
    const edited = input("DEMO-2099-03");
    edited.countries = edited.countries.map((c) => (c.code === "SK" ? { ...c, budget: "1000000.00" } : c));
    const setup = await getTenderSetup(id);
    edited.criteria = (setup?.criteria ?? []).map((c) => (c.name === "Commercial terms" ? { ...c, weight: 15 } : c.name === "Data, tools & reporting" ? { ...c, weight: 10 } : c));
    const outcome = await updateTender(id, edited, actor, "2026-11-30", false);
    expect(outcome).toMatchObject({ ok: true, changes: 4 });

    const after = await getCostInputs(id);
    expect(before?.plans.SK.budget.toFixed(2)).toBe("800000.00");
    expect(after?.plans.SK.budget.toFixed(2)).toBe("1000000.00");
    const audit = await db.select().from(auditLog).where(and(eq(auditLog.tenderId, id)));
    expect(audit.map((a) => [a.entity, a.field, a.oldValue, a.newValue]).filter(([, f]) => f !== "created")).toEqual(
      expect.arrayContaining([
        ["tender_country", "annual_budget_local", "800000.00", "1000000.00"],
        ["criterion", "weight", 10, 15],
        ["criterion", "weight", 15, 10],
        ["tender", "criteria_fixed_on", TODAY, "2026-11-30"],
      ]),
    );
    const crit = await db.select().from(criteria).where(eq(criteria.tenderId, id));
    expect(crit.every((c) => c.fixedOn === "2026-11-30")).toBe(true);
  });

  it("asks before removing a country that has offer fields, and keeps a scored criterion", async () => {
    const id = await create("DEMO-2099-04");
    const [agency] = await db.select().from(agencies).limit(1);
    const [offer] = await db
      .insert(offers)
      .values({ tenderId: id, agencyId: agency.id, countries: ["PL"], receivedOn: TODAY, extractionLabel: "test", source: "paste" })
      .returning({ id: offers.id });
    await db.insert(offerFields).values({ offerId: offer.id, fieldKey: "cpm.tv", countryCode: "PL", value: { amount: "90", currency: "PLN" }, verification: "verified" });

    const withoutPoland = { ...input("DEMO-2099-04") };
    withoutPoland.countries = withoutPoland.countries.filter((c) => c.code !== "PL");
    withoutPoland.fx = withoutPoland.fx.filter((r) => r.currency !== "PLN");
    expect(await updateTender(id, withoutPoland, actor, TODAY, false)).toEqual({ ok: false, confirm: { countries: ["PL"] } });
    expect((await getCostInputs(id))?.countries).toEqual(["CZ", "SK", "PL"]);
    const removed = await updateTender(id, { ...withoutPoland, criteria: (await getTenderSetup(id))?.criteria ?? [] }, actor, TODAY, true);
    expect(removed.ok).toBe(true);
    expect((await getCostInputs(id))?.countries).toEqual(["CZ", "SK"]);

    // A scored criterion cannot be removed.
    const setup = await getTenderSetup(id);
    const team = setup?.criteria.find((c) => c.name === "Team & local market expertise");
    await db.insert(scores).values({ tenderId: id, offerId: offer.id, criterionId: team?.id ?? "", scorerId: actor.id, score: 3, comment: "Integration test score." });
    const withoutTeam = { ...withoutPoland, criteria: (setup?.criteria ?? []).filter((c) => c.id !== team?.id).map((c) => (c.name === "Data, tools & reporting" ? { ...c, weight: 30 } : c)) };
    expect(await updateTender(id, withoutTeam, actor, TODAY, true)).toEqual({ ok: false, errors: { criteria: '"Team & local market expertise" has scores and cannot be removed.' } });
  });
});

describe("locked quality scores freeze criteria and weights (owner, after PR #23)", () => {
  it("refuses a weight change while locked, keeps the rest of the setup editable, and reopens on unlock with a reason", async () => {
    const id = await create("DEMO-2099-05");
    const procurement = { ...actor, role: "procurement" };
    await lockScores(id, procurement);
    const setup = await getTenderSetup(id);
    const reweighted = (setup?.criteria ?? []).map((c) => (c.name === "Commercial terms" ? { ...c, weight: 15 } : c.name === "Data, tools & reporting" ? { ...c, weight: 10 } : c));

    const edited = input("DEMO-2099-05");
    expect(await updateTender(id, { ...edited, criteria: reweighted }, actor, TODAY, false)).toEqual({ ok: false, errors: { criteria: CRITERIA_LOCK_MESSAGE } });
    const unchanged = await db.select({ name: criteria.name, weight: criteria.weight }).from(criteria).where(eq(criteria.tenderId, id));
    expect(unchanged.find((c) => c.name === "Commercial terms")?.weight).toBe(10);

    // The same criteria as stored: a budget change still saves.
    const budgetOnly = { ...edited, criteria: setup?.criteria ?? [], countries: edited.countries.map((c) => (c.code === "SK" ? { ...c, budget: "900000.00" } : c)) };
    expect(await updateTender(id, budgetOnly, actor, TODAY, false)).toMatchObject({ ok: true });

    await unlockScores(id, "Criteria need a correction before scoring.", procurement);
    expect(await updateTender(id, { ...budgetOnly, criteria: reweighted }, actor, TODAY, false)).toMatchObject({ ok: true });
    const after = await db.select({ name: criteria.name, weight: criteria.weight }).from(criteria).where(eq(criteria.tenderId, id));
    expect(after.find((c) => c.name === "Commercial terms")?.weight).toBe(15);
  });
});

describe("getNewTenderDefaults", () => {
  it("suggests each currency's rate from the latest real tender that has it, so a euro-only tender hides none", async () => {
    // The seed's tenders share a creation time; the completed tender (euro markets only) has no CZK, PLN or RON rate.
    const { fx } = await getNewTenderDefaults(2099);
    expect(Object.fromEntries(Object.entries(fx).map(([c, r]) => [c, r?.rate]))).toEqual({ CZK: "25.000000", PLN: "4.300000", RON: "5.000000" });
  });
});
