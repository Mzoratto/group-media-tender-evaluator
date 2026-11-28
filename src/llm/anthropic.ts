import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { llmModels, type LlmModels } from "./config";
import { documentBlock, fieldsSystemPrompt, flagsSystemPrompt, suggestSystemPrompt } from "./prompts";
import type { FieldsInput, FlagsInput, LlmProvider, StepResult, SuggestInput, Usage } from "./provider";
import { fieldsOutputSchema, flagsOutputSchema, suggestOutputSchema } from "./schema";

/**
 * A provider failure. Its message is safe to show; details stay in the server log. `spent`: the answer arrived (so
 * the tokens were used) but could not be used; absent when the provider refused the request.
 */
export class LlmProviderError extends Error {
  constructor(
    message: string,
    readonly spent?: { model: string; usage: Usage },
  ) {
    super(message);
  }
}

/** A model id the provider does not accept. */
export class ModelNotAccepted extends LlmProviderError {}

const MAX_TOKENS = 16_000;

/**
 * Live provider (D28): one request per step with a structured output format (JSON schema generated from the zod
 * schema); the reply is parsed with zod again. Model ids come from LLM_MODEL / LLM_MODEL_FLAGS only, and both are
 * checked against the provider before the first request. Found in the first live run: the current models reject
 * `temperature`, and claude-sonnet-5-5 does not support a forced tool choice, hence structured output.
 */
export class AnthropicProvider implements LlmProvider {
  private readonly client: Anthropic;
  private verified: Promise<void> | null = null;

  constructor(
    readonly models: LlmModels = llmModels(),
    client?: Anthropic,
  ) {
    this.client = client ?? new Anthropic();
  }

  /** Asks the provider whether both model ids exist; runs once per provider. */
  verifyModels(): Promise<void> {
    this.verified ??= (async () => {
      for (const id of new Set([this.models.fields, this.models.flags])) {
        try {
          await this.client.models.retrieve(id);
        } catch (error) {
          this.verified = null;
          const status = error instanceof Anthropic.APIError ? ` (HTTP ${error.status})` : "";
          throw new ModelNotAccepted(`The provider does not accept the model id ${id}${status}`);
        }
      }
    })();
    return this.verified;
  }

  private async call<T>(model: string, system: string, user: string, step: { name: string; schema: z.ZodType<T> }): Promise<StepResult<T>> {
    await this.verifyModels();
    let message: Anthropic.Message;
    try {
      message = await this.client.messages
        .stream({
          model,
          max_tokens: MAX_TOKENS,
          system,
          messages: [{ role: "user", content: user }],
          output_config: { format: zodOutputFormat(step.schema) },
        })
        .finalMessage();
    } catch (error) {
      console.error(`LLM request failed (${model}, ${step.name}):`, error instanceof Anthropic.APIError ? `HTTP ${error.status} ${error.message}` : error);
      throw new LlmProviderError("Extraction failed (provider error)");
    }
    const usage = { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens };
    const spent = { model: message.model, usage };
    if (message.stop_reason === "max_tokens") throw new LlmProviderError(`The model's answer was cut off at ${MAX_TOKENS} tokens (${step.name})`, spent);
    const text = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new LlmProviderError(`The model's answer was not JSON (${step.name}); nothing was saved`, spent);
    }
    const parsed = step.schema.safeParse(json);
    if (!parsed.success) {
      console.error(`LLM output did not match ${step.name}:`, parsed.error.message);
      throw new LlmProviderError(`The model's answer did not have the expected shape (${step.name}); nothing was saved`, spent);
    }
    return { output: parsed.data, model: message.model, usage };
  }

  extractFields(input: FieldsInput) {
    return this.call(this.models.fields, fieldsSystemPrompt(input.countries), documentBlock(input.blocks), {
      name: "fields",
      schema: fieldsOutputSchema,
    });
  }

  extractFlags(input: FlagsInput) {
    return this.call(this.models.flags, flagsSystemPrompt(input.terms), documentBlock(input.blocks), {
      name: "flags",
      schema: flagsOutputSchema,
    });
  }

  suggestScore(input: SuggestInput) {
    const fields = input.fields.map((f) => `- ${f.label}${f.country ? ` (${f.country})` : ""}: ${f.value}${f.quote ? ` — quote: "${f.quote}"` : ""}`);
    const user = [
      `Criterion: ${input.criterion.name}`,
      `Description: ${input.criterion.description}`,
      `Agency: ${input.agencyName}`,
      "<confirmed_fields>",
      ...fields,
      "</confirmed_fields>",
    ].join("\n");
    return this.call(this.models.fields, suggestSystemPrompt(), user, {
      name: "suggestion",
      schema: suggestOutputSchema,
    });
  }
}
