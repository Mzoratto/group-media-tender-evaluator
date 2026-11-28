import { getTableConfig } from "drizzle-orm/pg-core";
import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { resolveDatabaseUrls } from "@/db/target";
import { GET } from "@/app/api/demo/reset/route";
import { DEMO_TABLES_DELETE_ORDER } from "../../seed/demo-tables";
import { migrateProduction } from "../../seed/migrate-production";
import { resetDemo } from "../../seed/reset";
import { MAIN_TENDER_ID } from "../../seed/data/tender";

// Slice 13 on the Neon "test" branch: the demo reset (D25), its route, and the production migration guard (D55),
// which is only ever pointed at the test branch here. Files run one at a time, and this one leaves the seeded state.
// The integration project points DATABASE_URL at the test branch; resolve the test URLs as the other files do.
const url = resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" }).direct;
const NOW = new Date("2026-11-28T10:00:00Z");

async function query<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return (await c.query<T>(sql, params)).rows;
  } finally {
    await c.end();
  }
}

/** Every demo table: its rows as JSON, sorted, over one connection. Benchmark records fed from offers get new ids each time: left out. */
async function fingerprint(): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    for (const table of DEMO_TABLES_DELETE_ORDER) {
      const name = getTableConfig(table).name;
      const { rows } = await c.query<{ j: string }>(`select (to_jsonb(x)${name === "benchmark_records" ? " - 'id'" : ""})::text j from "${name}" x order by 1`);
      out[name] = rows.map((r) => r.j);
    }
  } finally {
    await c.end();
  }
  return out;
}

/** What a visitor leaves behind: a confirmed field, a changed rate, a new tender, a Legal review, an audit row. */
async function visitorEdits(): Promise<void> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("update offer_fields set review_status = 'confirmed' where review_status = 'pending' and offer_id in (select id from offers where tender_id = $1)", [MAIN_TENDER_ID]);
    await c.query("update tender_fx_rates set rate_per_eur = 26.5 where tender_id = $1 and currency = 'CZK'", [MAIN_TENDER_ID]);
    await c.query(
      "insert into tenders (reference, title, type, category, contract_months, requested_payment_days, max_notice_days, audit_rights_required) values ('DEMO-2099-77', 'Visitor tender', 'rfq', 'media_buying', 12, 60, 90, true)",
    );
    await c.query(
      "insert into audit_log (user_id, user_name, tender_id, entity, entity_id, field, old_value, new_value) select id, name, $1::uuid, 'tender', $1::text, 'title', '\"a\"', '\"b\"' from users limit 1",
      [MAIN_TENDER_ID],
    );
  } finally {
    await c.end();
  }
}

const visitorTenders = async () => (await query<{ n: number }>("select count(*)::int n from tenders where title = 'Visitor tender'"))[0].n;

afterAll(async () => {
  await resetDemo(url);
});

describe("resetDemo (D25)", () => {
  it("restores exactly the seeded state after visitors' edits, and doing it again changes nothing", async () => {
    await resetDemo(url, NOW);
    const seeded = await fingerprint();
    await visitorEdits();
    expect(await visitorTenders()).toBe(1);
    await resetDemo(url, NOW);
    const reset = await fingerprint();
    for (const name of Object.keys(seeded)) expect(reset[name], name).toEqual(seeded[name]);
    await resetDemo(url, NOW);
    expect(await fingerprint()).toEqual(reset);
    // Three full resets and three fingerprints of every demo table.
  }, 180_000);

  it("is one transaction: readers see the previous data until it commits, and a failure changes nothing", async () => {
    await visitorEdits();
    let seenDuring = -1;
    await resetDemo(url, NOW, {
      beforeCommit: async () => {
        seenDuring = await visitorTenders();
      },
    });
    expect(seenDuring).toBe(1);
    expect(await visitorTenders()).toBe(0);

    await visitorEdits();
    await expect(
      resetDemo(url, NOW, {
        beforeCommit: async () => {
          throw new Error("planted failure");
        },
      }),
    ).rejects.toThrow("planted failure");
    expect(await visitorTenders()).toBe(1);
  });
});

describe("GET /api/demo/reset", () => {
  const call = (auth?: string) => GET(new Request("http://localhost/api/demo/reset", { headers: auth ? { authorization: auth } : {} }));
  const saved = process.env.CRON_SECRET;
  afterAll(() => {
    if (saved === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = saved;
  });

  it("answers 404 when CRON_SECRET is unset, without the header, and with a wrong secret", async () => {
    delete process.env.CRON_SECRET;
    expect((await call("Bearer anything")).status).toBe(404);
    process.env.CRON_SECRET = "test-secret-for-the-reset-route";
    expect((await call()).status).toBe(404);
    expect((await call("Bearer wrong-secret")).status).toBe(404);
    expect((await call("test-secret-for-the-reset-route")).status).toBe(404);
    expect(await visitorTenders()).toBe(1);
  });

  it("resets with the right secret", async () => {
    process.env.CRON_SECRET = "test-secret-for-the-reset-route";
    const response = await call("Bearer test-secret-for-the-reset-route");
    expect(response.status).toBe(200);
    // Main tender, planted-cases sample, e-auction sample (slice 12) and the completed tender.
    expect(await response.json()).toMatchObject({ ok: true, tenders: 4 });
    expect(await visitorTenders()).toBe(0);
  });
});

describe("npm run db:migrate:production (D55), pointed at the test branch only", () => {
  const log: string[] = [];
  it("refuses without --confirm production, before opening a connection", async () => {
    await expect(migrateProduction([], {}, (l) => log.push(l))).rejects.toThrow("To proceed: npm run db:migrate:production -- --confirm production");
  });

  it("refuses when the connection is not on the production branch", async () => {
    await expect(migrateProduction(["--confirm", "production"], { PRODUCTION_DATABASE_URL_UNPOOLED: url }, (l) => log.push(l))).rejects.toThrow(
      /Refusing to write: the connection is on test .*expects production/,
    );
    expect(log).toEqual([]);
  });
});
