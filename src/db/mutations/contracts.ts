import { eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type AuditChange } from "@/db/audit";
import { contracts } from "@/db/schema";
import type { ContractInput } from "@/domain/contracts";
import type { RoleActor } from "./compliance";
import type { MutationResult } from "./tender-settings";

// Contract tracker edits (slice 10). Only the procurement role adds, edits and archives contracts: a demo convenience
// tied to the role switcher, not access control. Every change writes audit rows in the same transaction.

function requireProcurement(actor: RoleActor): void {
  if (actor.role !== "procurement") throw new Error("Only a user with the procurement role can change contracts.");
}

/** Audit field names, as the audit page labels them, for each stored column a buyer can change. */
const AUDITED: Record<keyof ContractInput, string> = {
  supplier: "supplier",
  countryCode: "country_code",
  category: "category",
  annualValue: "annual_value",
  currency: "currency",
  fxRatePerEur: "fx_rate_per_eur",
  fxDate: "fx_date",
  startDate: "start_date",
  endDate: "end_date",
  noticeDays: "notice_days",
  autoRenewal: "auto_renewal",
  renewalTermMonths: "renewal_term_months",
};

export async function createContract(input: ContractInput, actor: RoleActor): Promise<{ id: string }> {
  requireProcurement(actor);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(contracts)
      .values({ ...input, createdBy: actor.id, updatedBy: actor.id })
      .returning({ id: contracts.id });
    await recordChanges(tx, actor, [{ tenderId: null, entity: "contract", entityId: row.id, field: "created", oldValue: null, newValue: input.supplier }]);
    return { id: row.id };
  });
}

export async function updateContract(id: string, input: ContractInput, actor: RoleActor): Promise<MutationResult> {
  requireProcurement(actor);
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(contracts).where(eq(contracts.id, id)).for("update");
    if (!existing) throw new Error("This contract no longer exists.");
    const changes: AuditChange[] = (Object.keys(AUDITED) as (keyof ContractInput)[]).map((key) => ({
      tenderId: null,
      entity: "contract",
      entityId: id,
      field: AUDITED[key],
      oldValue: existing[key],
      newValue: input[key],
    }));
    const written = await recordChanges(tx, actor, changes);
    if (written === 0) return { changed: false };
    await tx
      .update(contracts)
      .set({ ...input, updatedBy: actor.id, updatedAt: new Date() })
      .where(eq(contracts.id, id));
    return { changed: true };
  });
}

export async function setContractArchived(id: string, archived: boolean, actor: RoleActor): Promise<MutationResult> {
  requireProcurement(actor);
  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ archived: contracts.archived }).from(contracts).where(eq(contracts.id, id)).for("update");
    if (!existing) throw new Error("This contract no longer exists.");
    if (existing.archived === archived) return { changed: false };
    await tx.update(contracts).set({ archived, updatedBy: actor.id, updatedAt: new Date() }).where(eq(contracts.id, id));
    await recordChanges(tx, actor, [{ tenderId: null, entity: "contract", entityId: id, field: "archived", oldValue: existing.archived, newValue: archived }]);
    return { changed: true };
  });
}
