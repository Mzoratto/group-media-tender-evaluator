import type { RequestedTerms } from "@/domain/flags";
import type { TextBlock } from "@/domain/quote-check";
import type { FieldsOutput, FlagsOutput, SuggestOutput } from "./schema";

// The LLM steps (D28). Every result carries the model id that produced it and the tokens it used.

export type Usage = { inputTokens: number; outputTokens: number };
export type StepResult<T> = { output: T; model: string; usage: Usage };

export type FieldsInput = { blocks: readonly TextBlock[]; countries: readonly string[] };
export type FlagsInput = { blocks: readonly TextBlock[]; terms: RequestedTerms };
export type SuggestInput = {
  criterion: { name: string; description: string };
  agencyName: string;
  /** The agency's confirmed fields only, with their quotes. */
  fields: { label: string; country: string | null; value: string; quote: string | null }[];
};

export interface LlmProvider {
  extractFields(input: FieldsInput): Promise<StepResult<FieldsOutput>>;
  extractFlags(input: FlagsInput): Promise<StepResult<FlagsOutput>>;
  suggestScore(input: SuggestInput): Promise<StepResult<SuggestOutput>>;
}

export const addUsage = (a: Usage, b: Usage): Usage => ({ inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens });
export const NO_USAGE: Usage = { inputTokens: 0, outputTokens: 0 };
