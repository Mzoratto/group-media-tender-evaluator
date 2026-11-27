import Anthropic from "@anthropic-ai/sdk";
import { loadEnvLocal } from "@/db/target";
import { llmModels } from "@/llm/config";

// npm run llm:models: asks the provider whether LLM_MODEL and LLM_MODEL_FLAGS are accepted model ids. Uses the
// models endpoint only (no tokens). Prints model ids, never the API key.
async function main(): Promise<void> {
  loadEnvLocal();
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Missing environment variable ANTHROPIC_API_KEY");
  const models = llmModels();
  const client = new Anthropic();
  let failed = false;
  for (const [role, id] of [
    ["fields (LLM_MODEL)", models.fields],
    [`flags (${models.flagsFallback ? "LLM_MODEL, as LLM_MODEL_FLAGS is unset" : "LLM_MODEL_FLAGS"})`, models.flags],
  ] as const) {
    try {
      const m = await client.models.retrieve(id);
      console.log(`${role}: ${id} accepted (${m.display_name})`);
    } catch (error) {
      failed = true;
      const status = error instanceof Anthropic.APIError ? error.status : undefined;
      console.log(`${role}: ${id} NOT accepted${status ? ` (HTTP ${status})` : ""}`);
    }
  }
  if (failed) process.exit(1);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
