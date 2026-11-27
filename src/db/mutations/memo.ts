import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type Actor } from "@/db/audit";
import { getMemoInputs } from "@/db/queries/memo";
import { memoApprovals } from "@/db/schema";
import { approvalBlockers, buildMemo, memoHash } from "@/domain/memo";

// Named approval of the memo (slice 06, D11). The approver names the option and gives a comment; the memo
// as approved is stored with its hash. Append-only.

export async function approveMemo(
  input: { tenderId: string; optionId: string; comment: string },
  actor: Actor & { canApprove: boolean },
): Promise<{ approvalId: string }> {
  const comment = input.comment.trim();
  const inputs = await getMemoInputs(input.tenderId);
  if (!inputs) throw new Error("Tender not found");
  const memo = buildMemo(inputs);
  const blockers = approvalBlockers(memo, actor, input.optionId);
  if (comment.length < 10 || comment.length > 1000) blockers.push("Write a comment of 10 to 1000 characters.");
  if (blockers.length > 0) throw new Error(blockers.join(" "));
  const option = memo.options.find((o) => o.id === input.optionId);
  if (!option) throw new Error("Choose one of the listed options.");

  return db.transaction(async (tx) => {
    const [previous] = await tx
      .select({ optionLabel: memoApprovals.optionLabel })
      .from(memoApprovals)
      .where(eq(memoApprovals.tenderId, input.tenderId))
      .orderBy(desc(memoApprovals.approvedAt))
      .limit(1);
    const [row] = await tx
      .insert(memoApprovals)
      .values({
        tenderId: input.tenderId,
        optionId: option.id,
        optionLabel: option.label,
        approvedBy: actor.id,
        approvedByName: actor.name,
        comment,
        memoHash: memoHash(memo),
        snapshot: memo,
      })
      .returning({ id: memoApprovals.id });
    await recordChanges(tx, actor, [
      {
        tenderId: input.tenderId,
        entity: "memo",
        entityId: input.tenderId,
        field: "approval",
        oldValue: previous?.optionLabel ?? null,
        newValue: option.label,
        note: comment,
      },
    ]);
    return { approvalId: row.id };
  });
}
