import { getLlmMode } from "@/lib/mode";
import { AnthropicProvider } from "./anthropic";
import type { LlmProvider } from "./provider";

/** Live mode is off: the message names the missing variables, never their values (D12). */
export class LiveModeOff extends Error {
  constructor(readonly missing: string[]) {
    super(`Live mode is off. It needs: ${missing.join(", ")}`);
  }
}

/** More live calls than the hourly limit allows; nothing was sent. */
export class RateLimited extends Error {}

/** The live provider; throws LiveModeOff without ENABLE_LIVE_LLM=true, ANTHROPIC_API_KEY and LLM_MODEL. */
export function getLlmProvider(env: Record<string, string | undefined> = process.env): LlmProvider {
  const { mode, missing } = getLlmMode(env);
  if (mode !== "live") throw new LiveModeOff(missing);
  const global = globalThis as unknown as { llmProvider?: AnthropicProvider };
  // One per server process, so the model check runs once.
  global.llmProvider ??= new AnthropicProvider();
  return global.llmProvider;
}

export const CALLS_PER_HOUR = 10;
const HOUR = 60 * 60 * 1000;

/**
 * Cost control (slice 09): at most 10 live LLM calls per hour per server process; an upload counts as two. Reserves
 * the calls before they are made; throws RateLimited, and sends nothing, when they would exceed the limit.
 */
export function reserveLlmCalls(count: number, now = Date.now(), store = callLog()): void {
  while (store.length > 0 && store[0] <= now - HOUR) store.shift();
  if (store.length + count > CALLS_PER_HOUR) {
    const minutes = Math.max(1, Math.ceil((store[0] + HOUR - now) / 60_000));
    throw new RateLimited(`The live limit of ${CALLS_PER_HOUR} LLM calls an hour is used up; try again in about ${minutes} minutes.`);
  }
  for (let i = 0; i < count; i++) store.push(now);
}

function callLog(): number[] {
  const global = globalThis as unknown as { llmCallLog?: number[] };
  global.llmCallLog ??= [];
  return global.llmCallLog;
}
