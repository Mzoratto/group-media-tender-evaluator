import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type Actor } from "@/db/audit";
import { getFlagSuggestions } from "@/db/queries/flag-suggestions";
import { offerFlagSuggestions } from "@/db/schema";
import { parseDecisionReason } from "@/domain/edit-rules";
import type { MutationResult } from "./tender-settings";

export type FlagDecision = "confirmed" | "dismissed";

/**
 * A person confirms or dismisses an LLM flag suggestion, with a reason; audited (D29). A disagreement (the fields
 * do not reflect the flag) cannot be confirmed: correct the field first, or dismiss the suggestion.
 */
export async function decideFlagSuggestion(
  input: { tenderId: string; offerId: string; suggestionId: string; decision: FlagDecision; reason: string },
  actor: Actor,
): Promise<MutationResult> {
  const reason = parseDecisionReason(input.reason);
  if (!reason.ok) throw new Error(reason.error);
  const suggestion = (await getFlagSuggestions(input.tenderId)).get(input.offerId)?.find((s) => s.id === input.suggestionId);
  if (!suggestion) throw new Error("This flag suggestion is not part of this offer.");
  if (input.decision === "confirmed" && suggestion.agreement.status === "disagrees") {
    throw new Error(`The fields do not reflect this flag. Correct the field "${suggestion.fieldLabel}" first, or dismiss the suggestion.`);
  }
  if (suggestion.status === input.decision && suggestion.decisionReason === reason.value) return { changed: false };

  return db.transaction(async (tx) => {
    const updated = await tx
      .update(offerFlagSuggestions)
      .set({ status: input.decision, decisionReason: reason.value, decidedBy: actor.id, decidedAt: new Date() })
      .where(and(eq(offerFlagSuggestions.id, input.suggestionId), eq(offerFlagSuggestions.offerId, input.offerId)))
      .returning({ id: offerFlagSuggestions.id });
    if (updated.length === 0) throw new Error("This flag suggestion is not part of this offer.");
    await recordChanges(tx, actor, [
      {
        tenderId: input.tenderId,
        entity: "flag_suggestion",
        entityId: `${input.offerId}:${suggestion.type}:${input.suggestionId}`,
        field: "status",
        oldValue: suggestion.status,
        newValue: input.decision,
        note: reason.value,
      },
    ]);
    return { changed: true };
  });
}
