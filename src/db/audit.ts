import { db } from "@/db";
import { auditLog } from "@/db/schema";

export type Actor = { id: string; name: string };

export type AuditChange = {
  tenderId: string | null;
  entity: string;
  entityId: string;
  field: string;
  oldValue: unknown;
  newValue: unknown;
  note?: string;
};

/** Anything with `insert`: the db itself or a transaction. */
type Writer = Pick<typeof db, "insert">;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Writes one audit row per change whose value actually changed, in the caller's transaction.
 * Returns the number of rows written (0 for a no-op save).
 */
export async function recordChanges(tx: Writer, actor: Actor, changes: AuditChange[]): Promise<number> {
  const rows = changes
    .filter((c) => !same(c.oldValue, c.newValue))
    .map((c) => ({
      userId: actor.id,
      userName: actor.name,
      tenderId: c.tenderId,
      entity: c.entity,
      entityId: c.entityId,
      field: c.field,
      oldValue: c.oldValue ?? null,
      newValue: c.newValue ?? null,
      note: c.note ?? null,
    }));
  if (rows.length > 0) await tx.insert(auditLog).values(rows);
  return rows.length;
}
