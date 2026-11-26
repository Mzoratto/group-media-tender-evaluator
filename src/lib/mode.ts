export type LlmMode = { mode: "offline" | "live"; missing: string[] };

/**
 * Live LLM calls (uploads, score suggestions) need all three variables (D12). Otherwise the app runs
 * offline on saved extractions. Returns variable names only, never values.
 */
export function getLlmMode(env: Record<string, string | undefined> = process.env): LlmMode {
  const missing: string[] = [];
  if (env.ENABLE_LIVE_LLM !== "true") missing.push("ENABLE_LIVE_LLM=true");
  if (!env.ANTHROPIC_API_KEY) missing.push("ANTHROPIC_API_KEY");
  if (!env.LLM_MODEL) missing.push("LLM_MODEL");
  return { mode: missing.length === 0 ? "live" : "offline", missing };
}
