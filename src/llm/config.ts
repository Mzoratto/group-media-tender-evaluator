// Model ids come from the environment only (D28): no model id appears in code.

export type LlmModels = { fields: string; flags: string; flagsFallback: boolean };

/** Fields use LLM_MODEL; flags use LLM_MODEL_FLAGS, falling back to LLM_MODEL when unset or empty. */
export function llmModels(env: Record<string, string | undefined> = process.env): LlmModels {
  const fields = env.LLM_MODEL?.trim();
  if (!fields) throw new Error("Missing environment variable LLM_MODEL");
  const flags = env.LLM_MODEL_FLAGS?.trim();
  return { fields, flags: flags || fields, flagsFallback: !flags };
}
