import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { createContract, setContractArchived, updateContract } from "@/db/mutations/contracts";
import { getContract, listContracts } from "@/db/queries/contracts";
import { getShellCounts } from "@/db/queries/shell";
import { auditLog, contracts } from "@/db/schema";
import { resolveDatabaseUrls } from "@/db/target";
import { addDays, formatCalendarDate } from "@/domain/calc";
import { contractTimeline, type ContractInput } from "@/domain/contracts";
import { todayInPrague } from "@/lib/today";
import { seedUuid } from "../../seed/ids";
import { SEED_USERS } from "../../seed/data/users";
import { resetDemo } from "../../seed/reset";

// Contract tracker (slice 10) on the Neon "test" branch. The demo reset before and after removes what this adds.
const urls = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });
const user = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role };
};
const petra = user("petra");
const ana = user("ana");
const brindlequay = seedUuid("contract:brindlequay");
const skelloway = seedUuid("contract:skelloway");

beforeAll(() => resetDemo(urls.direct));
afterAll(() => resetDemo(urls.direct));

const today = () => todayInPrague();
async function buckets() {
  const t = today();
  const counts: Record<string, number> = {};
  for (const c of await listContracts()) if (!c.archived) counts[contractTimeline(c, t).bucket] = (counts[contractTimeline(c, t).bucket] ?? 0) + 1;
  return counts;
}

function inputFrom(c: NonNullable<Awaited<ReturnType<typeof getContract>>>): ContractInput {
  return {
    supplier: c.supplier,
    countryCode: c.countryCode as ContractInput["countryCode"],
    category: c.category as ContractInput["category"],
    annualValue: c.annualValue,
    currency: c.currency,
    fxRatePerEur: c.fxRatePerEur,
    fxDate: c.fxDate,
    startDate: c.startDate,
    endDate: c.endDate,
    noticeDays: c.noticeDays,
    autoRenewal: c.autoRenewal,
    renewalTermMonths: c.renewalTermMonths,
  };
}

const contractAudit = (id: string) => db.select().from(auditLog).where(and(eq(auditLog.entity, "contract"), eq(auditLog.entityId, id)));

describe("seeded contracts", () => {
  it("split 1 passed, 3 within 90 days, 2 at 91–180 days and 4 later, counted from today in Prague", async () => {
    expect(await buckets()).toEqual({ passed: 1, within_90: 3, within_180: 2, later: 4 });
  });

  it("state what the passed deadline means for the contract that renews automatically", async () => {
    const c = await getContract(skelloway);
    if (!c) throw new Error("seeded contract missing");
    const t = contractTimeline(c, today());
    expect(t.daysToDeadline).toBe(-21);
    expect(t.summary).toBe(`Notice deadline passed 21 days ago · renews automatically on ${formatCalendarDate(addDays(c.endDate, 1))} for 12 months`);
  });

  it("count in the sidebar per country, active only, with the total (slice 11 country filter)", async () => {
    const counts = await getShellCounts();
    expect(counts.contracts).toBe(10);
    expect(counts.contractsByCountry).toEqual({ PL: 2, CZ: 2, RO: 2, SK: 1, HR: 1, ME: 1, LT: 1 });
  });
});

describe("editing a contract", () => {
  it("moves it between windows when its end date changes, and audits each changed field", async () => {
    const before = await getContract(brindlequay);
    if (!before) throw new Error("seeded contract missing");
    expect(contractTimeline(before, today()).bucket).toBe("within_90");
    const later = addDays(before.endDate, 120);

    expect(await updateContract(brindlequay, { ...inputFrom(before), endDate: later }, petra)).toEqual({ changed: true });
    const after = await getContract(brindlequay);
    expect(after && contractTimeline(after, today()).bucket).toBe("within_180");
    expect(after?.updatedByName).toBe(petra.name);
    const rows = await contractAudit(brindlequay);
    expect(rows.map((r) => [r.field, r.oldValue, r.newValue, r.userName])).toEqual([["end_date", before.endDate, later, petra.name]]);
    expect(await buckets()).toEqual({ passed: 1, within_90: 2, within_180: 3, later: 4 });
  });

  it("writes nothing for a save without changes", async () => {
    const c = await getContract(brindlequay);
    if (!c) throw new Error("contract missing");
    const auditBefore = (await contractAudit(brindlequay)).length;
    expect(await updateContract(brindlequay, inputFrom(c), petra)).toEqual({ changed: false });
    expect((await contractAudit(brindlequay)).length).toBe(auditBefore);
  });

  it("is refused for roles other than procurement", async () => {
    const c = await getContract(brindlequay);
    if (!c) throw new Error("contract missing");
    await expect(updateContract(brindlequay, { ...inputFrom(c), noticeDays: 30 }, ana)).rejects.toThrow("Only a user with the procurement role");
    await expect(setContractArchived(brindlequay, true, ana)).rejects.toThrow("Only a user with the procurement role");
  });
});

describe("adding and archiving", () => {
  it("adds a contract with one audit row, and archiving takes it out of the windows", async () => {
    const t = today();
    const { id } = await createContract(
      {
        supplier: "Integration Test Supplier",
        countryCode: "RO",
        category: "production",
        annualValue: "100000.00",
        currency: "RON",
        fxRatePerEur: "5.000000",
        fxDate: t,
        startDate: addDays(t, -100),
        endDate: addDays(t, 40),
        noticeDays: 30,
        autoRenewal: false,
        renewalTermMonths: null,
      },
      petra,
    );
    expect((await contractAudit(id)).map((r) => [r.field, r.newValue])).toEqual([["created", "Integration Test Supplier"]]);
    expect((await buckets()).within_90).toBe(3);

    expect(await setContractArchived(id, true, petra)).toEqual({ changed: true });
    expect(await setContractArchived(id, true, petra)).toEqual({ changed: false });
    expect((await buckets()).within_90).toBe(2);
    expect((await getContract(id))?.archived).toBe(true);
    expect((await contractAudit(id)).map((r) => r.field).sort()).toEqual(["archived", "created"]);
  });

  it("is held to the renewal rule by the database too", async () => {
    await expect(db.update(contracts).set({ autoRenewal: true, renewalTermMonths: null }).where(eq(contracts.id, brindlequay))).rejects.toThrow();
    await expect(db.update(contracts).set({ autoRenewal: false, renewalTermMonths: 12 }).where(eq(contracts.id, brindlequay))).rejects.toThrow();
  });
});
