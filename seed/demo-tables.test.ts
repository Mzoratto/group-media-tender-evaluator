import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { DEMO_TABLES_DELETE_ORDER } from "./demo-tables";

const tables = (Object.values(schema) as unknown[]).filter((v): v is PgTable => is(v, PgTable));
const name = (t: PgTable) => getTableConfig(t).name;

describe("the demo reset's table list (D25)", () => {
  it("covers every table in the schema, so a new table cannot be left out of the reset", () => {
    expect(DEMO_TABLES_DELETE_ORDER.map(name).sort()).toEqual(tables.map(name).sort());
  });

  it("deletes every table before the tables it references", () => {
    const position = new Map(DEMO_TABLES_DELETE_ORDER.map((t, i) => [name(t), i]));
    for (const table of tables) {
      for (const fk of getTableConfig(table).foreignKeys) {
        const parent = name(fk.reference().foreignTable);
        if (parent === name(table)) continue;
        expect(position.get(name(table)), `${name(table)} before ${parent}`).toBeLessThan(position.get(parent) ?? -1);
      }
    }
  });
});
