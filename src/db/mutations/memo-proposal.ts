import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type Actor } from "@/db/audit";
import { getMemoInputs } from "@/db/queries/memo";
import { memoProposals } from "@/db/schema";
import { requireScoresLocked } from "./blind-scoring";

// The procurement proposal (owner, after PR #7): a person's proposed option with reasons, entered by the
// procurement role. The app itself never proposes. Append-only; audited.

export async function proposeOption(
  input: { tenderId: string; optionId: string; reasons: string },
  actor: Actor & { role: string },
): Promise<{ changed: boolean }> {
  if (actor.role !== "procurement") throw new Error("Only the procurement role enters the procurement proposal.");
  const reasons = input.reasons.trim();
  if (reasons.length < 10 || reasons.length > 3000) throw new Error("Give the reasons in 10 to 3000 characters.");
  const inputs = await getMemoInputs(input.tenderId);
  if (!inputs) throw new Error("Tender not found");
  const option = inputs.options.find((o) => o.id === input.optionId);
  if (!option) throw new Error("Choose one of the listed options.");

  return db.transaction(async (tx) => {
    await requireScoresLocked(tx, input.tenderId);
    const [current] = await tx
      .select()
      .from(memoProposals)
      .where(eq(memoProposals.tenderId, input.tenderId))
      .orderBy(desc(memoProposals.proposedAt))
      .limit(1);
    if (current && current.optionId === option.id && current.reasons === reasons) return { changed: false };
    await tx.insert(memoProposals).values({
      tenderId: input.tenderId,
      optionId: option.id,
      optionLabel: option.label,
      reasons,
      proposedBy: actor.id,
      proposedByName: actor.name,
    });
    await recordChanges(tx, actor, [
      { tenderId: input.tenderId, entity: "memo", entityId: input.tenderId, field: "proposal", oldValue: current?.optionLabel ?? null, newValue: option.label, note: reasons },
    ]);
    return { changed: true };
  });
}
