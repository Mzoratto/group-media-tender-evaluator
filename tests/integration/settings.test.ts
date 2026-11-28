import { and, desc, eq, gte } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { type Actor } from "@/db/audit";
import {
  setCoordinationCost,
  setFxRate,
  setNearTieTolerance,
  setReferenceCpmOverride,
  setScenarioPercentages,
} from "@/db/mutations/tender-settings";
import { getCostInputs } from "@/db/queries/tenders";
import { auditLog } from "@/db/schema";
import { dec, offerCosts, scenarioFactor } from "@/domain/calc";
import { offerId } from "../../seed/data/offers";
import { MAIN_TENDER_ID, SEED_FX_SOURCE } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { dbNow } from "../support/db-clock";

// Runs on the Neon "test" branch. Every test restores the seed values it changes.
const martin = SEED_USERS.find((u) => u.key === "martin");
if (!martin) throw new Error("seed user missing");
const actor: Actor = { id: martin.id, name: martin.name };

async function auditSince(since: Date) {
  return db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.tenderId, MAIN_TENDER_ID), gte(auditLog.at, since)))
    .orderBy(desc(auditLog.at));
}

afterAll(async () => {
  await setCoordinationCost(MAIN_TENDER_ID, "0.00", actor);
  await setScenarioPercentages(MAIN_TENDER_ID, { low: "-20.00", high: "20.00" }, actor);
  await setNearTieTolerance(MAIN_TENDER_ID, "1.00", actor);
});

describe("setCoordinationCost", () => {
  it("writes one audit row with the user, old and new value", async () => {
    const since = await dbNow();
    expect(await setCoordinationCost(MAIN_TENDER_ID, "15000.00", actor)).toEqual({ changed: true });
    const rows = await auditSince(since);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: actor.id,
      userName: "Martin Krejčí",
      entity: "tender",
      entityId: MAIN_TENDER_ID,
      field: "coordination_cost_eur",
      oldValue: "0.00",
      newValue: "15000.00",
    });
  });

  it("writes nothing when the value does not change", async () => {
    await setCoordinationCost(MAIN_TENDER_ID, "15000.00", actor);
    const since = await dbNow();
    expect(await setCoordinationCost(MAIN_TENDER_ID, "15000.00", actor)).toEqual({ changed: false });
    expect(await auditSince(since)).toHaveLength(0);
  });
});

describe("setScenarioPercentages", () => {
  it("audits each changed percentage separately", async () => {
    const since = await dbNow();
    await setScenarioPercentages(MAIN_TENDER_ID, { low: "-25.00", high: "20.00" }, actor);
    const rows = await auditSince(since);
    expect(rows.map((r) => [r.field, r.oldValue, r.newValue])).toEqual([["scenario_low_pct", "-20.00", "-25.00"]]);
  });
});

describe("setFxRate", () => {
  it("changes EUR totals and audits each changed field", async () => {
    const before = await getCostInputs(MAIN_TENDER_ID);
    const original = before?.fx.CZK;
    if (!before || !original) throw new Error("seeded tender missing");
    const since = await dbNow();
    try {
      await setFxRate(MAIN_TENDER_ID, "CZK", { rate: "24.000000", date: original.date, source: "Treasury check" }, actor);
      const rows = await auditSince(since);
      expect(rows.map((r) => r.field).sort()).toEqual(["rate_per_eur", "source_label"]);
      expect(rows.find((r) => r.field === "rate_per_eur")).toMatchObject({
        entity: "tender_fx_rate",
        entityId: `${MAIN_TENDER_ID}:CZK`,
        oldValue: "25.000000",
        newValue: "24.000000",
      });

      const after = await getCostInputs(MAIN_TENDER_ID);
      const offer = after?.offers.find((o) => o.offerId === offerId("ombrevale"));
      if (!after || !offer) throw new Error("offer missing");
      const cz = offerCosts(after.plans, after.fx, offer.input, scenarioFactor(dec("0"))).byCountry.CZ;
      // 55,995,000 CZK / 24 = 2,333,125 EUR (was 2,239,800 at 25).
      expect(cz.status === "complete" && cz.totalEur.toString()).toBe("2333125");
    } finally {
      await setFxRate(MAIN_TENDER_ID, "CZK", { rate: "25.000000", date: original.date, source: SEED_FX_SOURCE }, actor);
    }
  });

  it("refuses to edit the EUR row", async () => {
    await expect(setFxRate(MAIN_TENDER_ID, "EUR", { rate: "2.000000", date: "2026-11-01", source: "x" }, actor)).rejects.toThrow(
      /EUR/,
    );
  });
});

describe("setNearTieTolerance", () => {
  it("is audited like other edits", async () => {
    const since = await dbNow();
    await setNearTieTolerance(MAIN_TENDER_ID, "0.50", actor);
    const rows = await auditSince(since);
    expect(rows.map((r) => [r.field, r.oldValue, r.newValue, r.userName])).toEqual([
      ["near_tie_tolerance_pct", "1.00", "0.50", "Martin Krejčí"],
    ]);
  });
});

describe("setReferenceCpmOverride", () => {
  it("overrides and restores the benchmark median, audited both ways", async () => {
    const since = await dbNow();
    try {
      await setReferenceCpmOverride(MAIN_TENDER_ID, "CZ", "tv", "110.0000", actor);
      const overridden = await getCostInputs(MAIN_TENDER_ID);
      expect(overridden?.plans.CZ.refCpm.tv?.toString()).toBe("110");
      expect(overridden?.refMeta.CZ.tv.overridden).toBe(true);
    } finally {
      await setReferenceCpmOverride(MAIN_TENDER_ID, "CZ", "tv", null, actor);
    }
    const restored = await getCostInputs(MAIN_TENDER_ID);
    expect(restored?.plans.CZ.refCpm.tv?.toString()).toBe("100");
    const rows = await auditSince(since);
    expect(rows.map((r) => [r.field, r.oldValue, r.newValue])).toEqual([
      ["override_cpm_local", "110.0000", null],
      ["override_cpm_local", null, "110.0000"],
    ]);
  });
});
