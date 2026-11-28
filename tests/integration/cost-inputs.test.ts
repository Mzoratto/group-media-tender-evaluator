import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { offerCosts, scenarioFactor, dec } from "@/domain/calc";
import { getCostInputs, listTenders } from "@/db/queries/tenders";
import { resolveDatabaseUrls } from "@/db/target";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { offerId } from "../../seed/data/offers";
import { seedDatabase } from "../../seed/seed";

// Runs against the Neon "test" branch (see vitest.config.mts and global-setup.ts).
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const pool = new Pool({ connectionString: urls.direct, max: 1 });
afterAll(() => pool.end());

const TABLES = [
  "users",
  "tenders",
  "tender_countries",
  "tender_channel_splits",
  "tender_fx_rates",
  "tender_reference_cpms",
  "benchmark_records",
  "agencies",
  "offers",
  "offer_documents",
  "offer_fields",
];

async function rowCounts(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const table of TABLES) {
    const { rows } = await pool.query<{ n: string }>(`select count(*)::text as n from ${table}`);
    out[table] = Number(rows[0].n);
  }
  return out;
}

describe("seed", () => {
  it("is idempotent: a second run changes no row counts", async () => {
    const before = await rowCounts();
    await seedDatabase(urls.direct);
    expect(await rowCounts()).toEqual(before);
    // 52 + 52 + 16 + 16 fields on the four main offers, 12 on the planted-cases sample, 22 + 22 on the completed
    // tender's two offers; one document each.
    expect(before.offer_fields).toBe(192);
    expect(before.offer_documents).toBe(7);
  });
});

describe("getCostInputs (seeded tender)", () => {
  it("lists the seeded tender as a real tender, not a sample", async () => {
    const tenders = await listTenders();
    const main = tenders.find((t) => t.id === MAIN_TENDER_ID);
    expect(main).toMatchObject({ isSample: false, countryCount: 7, offerCount: 4 });
  });

  it("returns the four offers with the countries each one covers", async () => {
    const inputs = await getCostInputs(MAIN_TENDER_ID);
    expect(inputs?.offers.map((o) => [o.agencyName, o.input.countries.length])).toEqual([
      ["Ombrevale Media Network", 7],
      ["Tessaride Collective", 7],
      ["Wrzosmark Media", 1],
      ["Oltenvia Media", 1],
    ]);
  });

  it("Ombrevale CZ, expected scenario, matches the hand calculation", async () => {
    // Quoted CZ CPMs are exactly 90% of the reference CPMs, so media = 60,000,000 × 0.9 = 54,000,000 CZK.
    // Marginal commission: 4.5% × 25,000,000 + 3.0% × 29,000,000 = 1,995,000. Retained rebate: nothing subtracted.
    const inputs = await getCostInputs(MAIN_TENDER_ID);
    if (!inputs) throw new Error("seeded tender missing");
    const offer = inputs.offers.find((o) => o.offerId === offerId("ombrevale"));
    if (!offer) throw new Error("Ombrevale offer missing");
    const cz = offerCosts(inputs.plans, inputs.fx, offer.input, scenarioFactor(dec("0"))).byCountry.CZ;
    if (cz.status !== "complete") throw new Error(JSON.stringify(cz.missing));
    expect(cz.mediaCost.toString()).toBe("54000000");
    expect(cz.remuneration?.toString()).toBe("1995000");
    expect(cz.totalLocal.toString()).toBe("55995000");
    expect(cz.totalEur.toString()).toBe("2239800");
  });

  it("every seeded offer is complete in every country it covers", async () => {
    const inputs = await getCostInputs(MAIN_TENDER_ID);
    if (!inputs) throw new Error("seeded tender missing");
    for (const offer of inputs.offers) {
      const costs = offerCosts(inputs.plans, inputs.fx, offer.input, scenarioFactor(dec("0")));
      expect(costs.group.status, offer.agencyName).toBe("complete");
    }
  });

  it("returns null for an unknown or malformed tender id", async () => {
    expect(await getCostInputs("00000000-0000-4000-8000-000000000000")).toBeNull();
    expect(await getCostInputs("not-a-uuid")).toBeNull();
  });
});
