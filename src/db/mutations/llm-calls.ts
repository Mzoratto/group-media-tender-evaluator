import { db } from "@/db";
import { llmCalls } from "@/db/schema";
import type { LlmCall } from "@/llm/metered";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Saves the calls a request made (slice 09 follow-up): model and tokens, linked to the offer when there is one. */
export async function recordLlmCalls(target: { tenderId: string; offerId: string | null; userId: string | null }, calls: readonly LlmCall[], tx: Tx | typeof db = db): Promise<void> {
  if (calls.length === 0) return;
  await tx.insert(llmCalls).values(
    calls.map((c) => ({
      tenderId: target.tenderId,
      offerId: target.offerId,
      purpose: c.purpose,
      model: c.model,
      inputTokens: c.usage.inputTokens,
      outputTokens: c.usage.outputTokens,
      succeeded: c.succeeded,
      userId: target.userId,
    })),
  );
}
