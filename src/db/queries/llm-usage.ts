import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { llmCalls } from "@/db/schema";
import type { ModelUsage } from "@/domain/llm-usage";

/** The live calls recorded for one offer, totalled per model. */
export async function getOfferLlmUsage(offerId: string): Promise<ModelUsage[]> {
  return db
    .select({
      model: llmCalls.model,
      purposes: sql<string[]>`array_agg(distinct ${llmCalls.purpose} order by ${llmCalls.purpose})`,
      calls: sql<number>`count(*)::int`,
      failed: sql<number>`(count(*) filter (where not ${llmCalls.succeeded}))::int`,
      inputTokens: sql<number>`sum(${llmCalls.inputTokens})::int`,
      outputTokens: sql<number>`sum(${llmCalls.outputTokens})::int`,
    })
    .from(llmCalls)
    .where(eq(llmCalls.offerId, offerId))
    .groupBy(llmCalls.model)
    .orderBy(llmCalls.model);
}
