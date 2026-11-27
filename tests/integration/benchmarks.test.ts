import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { type Actor } from "@/db/audit";
import { syncOffersToBenchmark } from "@/db/benchmark-feed";
import { confirmOfferField, correctOfferField } from "@/db/mutations/offer-fields";
import { setReferenceCpmOverride } from "@/db/mutations/tender-settings";
import { getBenchmarkBadges, listBenchmarks } from "@/db/queries/benchmarks";
import { getOfferComparison } from "@/db/queries/offers";
import { benchmarkRecords, offerFields, offers, tenderReferenceCpms } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { seedDatabase } from "../../seed/seed";
import { offerFieldId, offerId } from "../../seed/data/offers";
import { SAMPLE_TENDER_ID } from "../../seed/data/sample-tender";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { seedUuid } from "../../seed/ids";

// Runs on the Neon "test" branch; re-seeds afterwards, which also restores the fed records.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const petra = SEED_USERS.find((u) => u.key === "petra");
if (!petra) throw new Error("seed user missing");
const actor: Actor = { id: petra.id, name: petra.name };
const year = new Date().getUTCFullYear();

const wrzosmark = offerId("wrzosmark");
const wrzosmarkVideo = offerFieldId(wrzosmark, "PL", "cpm.online_video");
const wrzosmarkFee = offerFieldId(wrzosmark, "PL", "fixed_fee_annual");
const ombrevaleCzCommission = offerFieldId(offerId("ombrevale"), "CZ", "commission");
const sampleOffer = seedUuid(`offer:${SAMPLE_TENDER_ID}:sample-planted`);
const sampleVideo = offerFieldId(sampleOffer, "CZ", "cpm.online_video");

const recordsOf = (fieldId: string) => db.select().from(benchmarkRecords).where(eq(benchmarkRecords.sourceOfferFieldId, fieldId));

afterAll(async () => {
  await seedDatabase(urls.direct);
});

describe("offer fields feed the benchmark database", () => {
  it("holds one quoted record per reviewed price, dated with the offer's received date", async () => {
    const [record] = await recordsOf(wrzosmarkVideo);
    const [offer] = await db.select().from(offers).where(eq(offers.id, wrzosmark));
    expect(record).toMatchObject({ metric: "cpm", countryCode: "PL", channel: "online_video", currency: "PLN", kind: "quoted", recordedOn: offer.receivedOn });
    expect(record.sourceLabel).toBe("Wrzosmark Media offer: CPM: online video");
    expect(await recordsOf(wrzosmarkVideo)).toHaveLength(1);
  });

  it("stores commission as the effective rate with the headline beside it, and fees as a share of media cost", async () => {
    const [commission] = await recordsOf(ombrevaleCzCommission);
    expect(commission).toMatchObject({ metric: "commission_pct", rateBasis: "effective", headlinePct: "4.5000", currency: null });
    expect(Number(commission.value)).toBeCloseTo(3.69, 2);
    expect(commission.sourceLabel).toBe("Ombrevale Media Network offer: Commission (effective rate at expected volume)");
    const [fee] = await recordsOf(wrzosmarkFee);
    expect(fee).toMatchObject({ metric: "fee_pct", countryCode: "PL", amount: "600000.0000", currency: "PLN" });
    expect(Number(fee.value)).toBeCloseTo(5.17, 2);
  });

  it("drops the record while the field is pending, adds it on confirming, updates it on correcting", async () => {
    const [feeBefore] = await recordsOf(wrzosmarkFee);
    // As if the field were extracted again: back to pending, so it feeds nothing.
    await db.update(offerFields).set({ reviewStatus: "pending", reviewedBy: null, reviewedAt: null }).where(eq(offerFields.id, wrzosmarkVideo));
    await syncOffersToBenchmark(db, [wrzosmark]);
    expect(await recordsOf(wrzosmarkVideo)).toHaveLength(0);

    await confirmOfferField(wrzosmarkVideo, actor);
    expect(await recordsOf(wrzosmarkVideo)).toHaveLength(1);

    await correctOfferField(wrzosmarkVideo, { value: { amount: "40.00", currency: "PLN" }, reason: "Rate card page 3 says 40.00" }, actor);
    const records = await recordsOf(wrzosmarkVideo);
    expect(records.map((r) => r.value)).toEqual(["40.0000"]);
    // A dearer CPM raises the offer's media cost, so the same fee is a smaller share of it.
    const [feeAfter] = await recordsOf(wrzosmarkFee);
    expect(Number(feeAfter.value)).toBeLessThan(Number(feeBefore.value));
    expect(feeAfter.amount).toBe(feeBefore.amount);

    await correctOfferField(wrzosmarkVideo, { value: null, reason: "Not stated after all" }, actor);
    expect(await recordsOf(wrzosmarkVideo)).toHaveLength(0);
    await seedDatabase(urls.direct);
  });

  it("rebuilds fee shares when a setting that moves media cost changes", async () => {
    const [before] = await recordsOf(wrzosmarkFee);
    // A higher reference CPM buys fewer impressions, so the offer's media cost falls and the fee's share rises.
    await setReferenceCpmOverride(MAIN_TENDER_ID, "PL", "online_video", "50.00", actor);
    const [after] = await recordsOf(wrzosmarkFee);
    expect(Number(after.value)).toBeGreaterThan(Number(before.value));
    await seedDatabase(urls.direct);
  });

  it("sets seeded offers against the group median, with n, or says the data is insufficient", async () => {
    const comparison = await getOfferComparison(MAIN_TENDER_ID);
    const badges = await getBenchmarkBadges(MAIN_TENDER_ID, comparison);
    expect(badges.get(wrzosmarkVideo)?.map((b) => b.text)).toEqual([`10.0% below the group median CPM for online video in Poland (n = 5, ${year})`]);
    const rateCard = badges.get(offerFieldId(offerId("ombrevale"), null, "rate_card"))?.map((b) => b.text);
    expect(rateCard).toContain("Group median day rate for Programmatic specialist (EUR): insufficient data (n = 2)");
    expect(badges.get(wrzosmarkFee)?.map((b) => b.text)).toEqual([
      `Fee 5.17% of media cost (600,000.00 PLN a year): 65.6% above the group median fee share in Poland (n = 4, ${year})`,
    ]);
    expect(badges.get(ombrevaleCzCommission)?.map((b) => b.text)).toEqual([
      `Effective rate 3.69% at expected volume (headline 4.50%): 2.8% below the group median commission rate (n = 21, ${year})`,
    ]);
  });
});

describe("sample tenders (D22)", () => {
  it("never feed the database, and a record that slipped in is not counted", async () => {
    const before = await listBenchmarks({});
    await correctOfferField(sampleVideo, { value: { amount: "999.00", currency: "CZK" }, reason: "Test: sample stays out" }, actor);
    expect(await recordsOf(sampleVideo)).toHaveLength(0);

    // Defence in depth: even a record written straight to the table is left out of lists and medians.
    await db.insert(benchmarkRecords).values({
      metric: "cpm",
      countryCode: "CZ",
      channel: "online_video",
      year,
      value: "999",
      currency: "CZK",
      kind: "quoted",
      sourceLabel: "Planted",
      sourceOfferFieldId: sampleVideo,
      recordedOn: `${year}-01-02`,
    });
    const after = await listBenchmarks({});
    expect(after.map((r) => r.id).sort()).toEqual(before.map((r) => r.id).sort());
    await db.delete(benchmarkRecords).where(eq(benchmarkRecords.sourceOfferFieldId, sampleVideo));
  });

  it("leave the stored reference CPM snapshot alone", async () => {
    const [ref] = await db
      .select()
      .from(tenderReferenceCpms)
      .where(and(eq(tenderReferenceCpms.tenderId, MAIN_TENDER_ID), eq(tenderReferenceCpms.countryCode, "PL"), eq(tenderReferenceCpms.channel, "online_video")));
    expect([ref.cpmLocal, ref.sampleSize]).toEqual(["33.5400", 3]);
  });
});
