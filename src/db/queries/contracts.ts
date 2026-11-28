import { asc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { contracts, users } from "@/db/schema";
import type { Currency } from "@/domain/calc";

export type ContractRow = {
  id: string;
  supplier: string;
  countryCode: string;
  category: string;
  annualValue: string;
  currency: Currency;
  fxRatePerEur: string;
  fxDate: string;
  startDate: string;
  endDate: string;
  noticeDays: number;
  autoRenewal: boolean;
  renewalTermMonths: number | null;
  archived: boolean;
  updatedByName: string;
  updatedAt: Date;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const editor = alias(users, "editor");

const columns = {
  id: contracts.id,
  supplier: contracts.supplier,
  countryCode: contracts.countryCode,
  category: contracts.category,
  annualValue: contracts.annualValue,
  currency: contracts.currency,
  fxRatePerEur: contracts.fxRatePerEur,
  fxDate: contracts.fxDate,
  startDate: contracts.startDate,
  endDate: contracts.endDate,
  noticeDays: contracts.noticeDays,
  autoRenewal: contracts.autoRenewal,
  renewalTermMonths: contracts.renewalTermMonths,
  archived: contracts.archived,
  updatedByName: editor.name,
  updatedAt: contracts.updatedAt,
};

const asRow = (r: Omit<ContractRow, "currency"> & { currency: string }): ContractRow => ({ ...r, currency: r.currency as Currency });

/** Every contract, archived ones included; the page orders them by notice deadline and lists archived ones apart. */
export async function listContracts(): Promise<ContractRow[]> {
  const rows = await db
    .select(columns)
    .from(contracts)
    .innerJoin(editor, eq(editor.id, contracts.updatedBy))
    .orderBy(asc(contracts.endDate), asc(contracts.supplier));
  return rows.map(asRow);
}

export async function getContract(id: string): Promise<ContractRow | null> {
  if (!UUID.test(id)) return null;
  const [row] = await db.select(columns).from(contracts).innerJoin(editor, eq(editor.id, contracts.updatedBy)).where(eq(contracts.id, id));
  return row ? asRow(row) : null;
}
