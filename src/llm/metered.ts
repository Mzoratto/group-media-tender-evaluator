import { LlmProviderError } from "./anthropic";
import type { LlmProvider, StepResult, Usage } from "./provider";

// Every live call the app makes is recorded with its model and tokens (slice 09 follow-up). Wrapping the provider
// means no call site can forget one.

export type LlmPurpose = "fields" | "flags" | "suggest_score";
/** succeeded = false: the answer arrived (tokens used) but could not be used. */
export type LlmCall = { purpose: LlmPurpose; model: string; usage: Usage; succeeded: boolean };

/** The provider, reporting each call that used tokens (including an answer that arrived but was unusable). */
export function metered(provider: LlmProvider, onCall: (call: LlmCall) => void): LlmProvider {
  async function measure<T>(purpose: LlmPurpose, run: () => Promise<StepResult<T>>): Promise<StepResult<T>> {
    try {
      const result = await run();
      onCall({ purpose, model: result.model, usage: result.usage, succeeded: true });
      return result;
    } catch (error) {
      if (error instanceof LlmProviderError && error.spent) onCall({ purpose, ...error.spent, succeeded: false });
      throw error;
    }
  }
  return {
    extractFields: (input) => measure("fields", () => provider.extractFields(input)),
    extractFlags: (input) => measure("flags", () => provider.extractFlags(input)),
    suggestScore: (input) => measure("suggest_score", () => provider.suggestScore(input)),
  };
}
