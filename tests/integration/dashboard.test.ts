import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { approveMemo } from "@/db/mutations/memo";
import { confirmRevision } from "@/db/mutations/negotiation";
import { resolveSuggestion } from "@/db/mutations/scoring";
import { setCoordinationCost } from "@/db/mutations/tender-settings";
import { getMemo } from "@/db/queries/memo";
import { getNegotiation } from "@/db/queries/negotiation";
import { getReport } from "@/db/queries/report";
import { resolveDatabaseUrls } from "@/db/target";
import { dec } from "@/domain/calc";
import { parsePeriod, type Period } from "@/domain/report";
import { todayInPrague } from "@/lib/today";
import { COMPLETED_TENDER_ID } from "../../seed/data/completed-tender";
import { OMBREVALE_TV_CPM_REVISION_ID } from "../../seed/data/negotiation";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";
import { seedUuid } from "../../seed/ids";
import { resetDemo } from "../../seed/reset";

// Runs on the Neon "test" branch: the dashboard's figures (slice 11) on the seed, then after a confirmed revised
// figure and an approved award, through the same mutations the app uses.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const user = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role, canApprove: u.canApprove };
};
const petra = user("petra");
const martin = user("martin");
const ana = user("ana");
const SAMPLE_REFERENCES = /^DEMO-\d{4}-0[02]$/;

const today = todayInPrague();
const period = (p: string): Period => {
  const r = parsePeriod({ period: p });
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const thisMonth = period(today.slice(0, 7));
const longAgo = period("2020-Q1");

beforeAll(async () => {
  await resetDemo(urls.direct);
});
afterAll(async () => {
  await resetDemo(urls.direct);
});

describe("dashboard on the seed", () => {
  it("counts every running contract at its stored rate, and never a sample tender", async () => {
    const r = await getReport({ period: null, country: null, today });
    expect(r.spendTotal.count).toBe(10);
    expect(r.spendTotal.eur.toFixed(2)).toBe("3154534.88");
    expect(r.spendByCategory.reduce((s, x) => s.plus(x.eur), dec("0")).toFixed(2)).toBe("3154534.88");
    expect(r.windows).toEqual({ passed: 1, within_90: 3, within_180: 2, later: 4 });
    expect([...r.baseline, ...r.inProgress].map((t) => t.reference)).not.toContainEqual(expect.stringMatching(SAMPLE_REFERENCES));
    expect(r.inProgress.map((t) => t.reference)).toEqual(["DEMO-2027-01"]);
  });

  it("states insufficient data instead of a saving before an approved award, and has no negotiation saving yet", async () => {
    const r = await getReport({ period: null, country: null, today });
    const main = r.baseline.find((b) => b.tenderId === MAIN_TENDER_ID);
    expect(main?.saving).toEqual({ ok: false, reason: "Insufficient data: no approved award yet." });
    expect(r.negotiation.filter((n) => n.tenderId === MAIN_TENDER_ID)).toEqual([]);
  });

  it("counts the completed tender's approved saving and its negotiation saving as two separate figures", async () => {
    const r = await getReport({ period: null, country: null, today });
    const done = r.baseline.find((b) => b.tenderId === COMPLETED_TENDER_ID);
    expect(done?.saving.ok && done.saving.savingEur.toFixed(2)).toBe("45336.23");
    expect(r.negotiation.map((n) => [n.tenderId, n.agencyName, n.saving.comparable && n.saving.savingEur.toFixed(2)])).toEqual([
      [COMPLETED_TENDER_ID, "Adrivale Media", "4500.00"],
    ]);
  });

  it("narrows contracts to a country: Poland has two", async () => {
    const r = await getReport({ period: null, country: "PL", today });
    expect(r.spendByCountry.map((x) => [x.key, x.count])).toEqual([["PL", 2]]);
    expect(r.spendTotal.eur.toFixed(2)).toBe(r.spendByCountry[0].eur.toFixed(2));
  });
});

describe("after a confirmed revised figure and an approved award", () => {
  it("lists the offer's negotiation saving, per offer, in the period its figure was confirmed", async () => {
    await confirmRevision(OMBREVALE_TV_CPM_REVISION_ID, petra);
    const r = await getReport({ period: null, country: null, today });
    const ombrevale = (await getNegotiation(MAIN_TENDER_ID, null))?.find((o) => o.agencyName === "Ombrevale Media Network");
    const mainRows = (report: typeof r) => report.negotiation.filter((n) => n.tenderId === MAIN_TENDER_ID);
    expect(mainRows(r)).toHaveLength(1);
    const { saving } = mainRows(r)[0];
    expect(mainRows(r)[0]).toMatchObject({ agencyName: "Ombrevale Media Network", lastConfirmedOn: today, saving: ombrevale?.groupFigures.saving });
    expect(saving.comparable && saving.savingEur.isPositive()).toBe(true);

    expect(mainRows(await getReport({ period: thisMonth, country: null, today }))).toHaveLength(1);
    expect((await getReport({ period: longAgo, country: null, today })).negotiation).toEqual([]);
    // The revised figure is Czech: it makes the offer count in the Czech view, not the Polish one.
    expect((await getReport({ period: null, country: "CZ", today })).negotiation).toHaveLength(1);
    expect((await getReport({ period: null, country: "PL", today })).negotiation).toEqual([]);
  });

  it("counts the baseline saving of the approved option only, in the period it was approved", async () => {
    await resolveSuggestion(
      { tenderId: MAIN_TENDER_ID, suggestionId: seedUuid("suggestion:tessaride:strategy"), mode: "accept", score: "", comment: "Agree with the suggestion." },
      ana,
    );
    await approveMemo({ tenderId: MAIN_TENDER_ID, optionId: "best_mix", comment: "Lowest cost; we accept coordinating four agencies." }, martin);
    const memo = await getMemo(MAIN_TENDER_ID);
    const approvedTotal = memo?.memo.options.find((o) => o.id === "best_mix")?.totalEur;
    expect(approvedTotal).toBeTruthy();

    const r = await getReport({ period: null, country: null, today });
    const row = r.baseline.find((b) => b.tenderId === MAIN_TENDER_ID) as (typeof r.baseline)[number];
    expect(row.saving.ok).toBe(true);
    if (!row.saving.ok) return;
    expect(row.saving.baselineEur.toFixed(2)).toBe("10600000.00");
    expect(row.saving.savingEur.toFixed(2)).toBe(dec("10600000.00").minus(dec(approvedTotal as string)).toFixed(2));
    expect(row.approval).toMatchObject({ optionLabel: "Best mix (4 agencies)", approvedByName: martin.name, approvedOn: today, current: true });
    // An approved tender is no longer in progress.
    expect(r.inProgress).toEqual([]);

    expect((await getReport({ period: thisMonth, country: null, today })).baseline.filter((b) => b.tenderId === MAIN_TENDER_ID)).toHaveLength(1);
    const before = await getReport({ period: longAgo, country: null, today });
    expect(before.baseline).toEqual([]);
    // Neither the main tender nor the completed one was approved in 2020.
    expect(before.baselineNotCounted).toBe(2);
  });

  it("stops counting the saving when the approval goes out of date", async () => {
    await setCoordinationCost(MAIN_TENDER_ID, "10000.00", martin);
    const r = await getReport({ period: null, country: null, today });
    expect(r.baseline.find((b) => b.tenderId === MAIN_TENDER_ID)?.saving).toEqual({ ok: false, reason: "Insufficient data: the memo changed after its approval; the approval is out of date." });
    expect(r.inProgress.map((t) => t.reference)).toEqual(["DEMO-2027-01"]);
  });
});
