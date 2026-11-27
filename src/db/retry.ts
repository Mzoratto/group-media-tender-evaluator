// D27: Neon computes scale to zero; the first connection after a pause can time out or be refused while
// the compute wakes. Connection attempts (not queries) are retried with a short backoff.

const TRANSIENT_CODES: Record<string, true> = {
  ETIMEDOUT: true,
  ECONNREFUSED: true,
  ECONNRESET: true,
  EHOSTUNREACH: true,
  ENETUNREACH: true,
  EAI_AGAIN: true,
};
const TRANSIENT_MESSAGES = [/timeout exceeded when trying to connect/i, /connection terminated due to connection timeout/i];

export function isTransientConnectionError(error: unknown): boolean {
  if (error instanceof AggregateError) return error.errors.some(isTransientConnectionError);
  if (!(error instanceof Error)) return false;
  const code = "code" in error && typeof error.code === "string" ? error.code : undefined;
  if (code && TRANSIENT_CODES[code]) return true;
  if (error.cause && isTransientConnectionError(error.cause)) return true;
  return TRANSIENT_MESSAGES.some((pattern) => pattern.test(error.message));
}

export type RetryOptions = {
  /** One delay per retry; the number of attempts is delaysMs.length + 1. */
  delaysMs: number[];
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, error: unknown) => void;
};

function wait(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  const sleep = options.sleep ?? wait;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      const delay = options.delaysMs[attempt];
      if (delay === undefined || !isTransientConnectionError(error)) throw error;
      options.onRetry?.(attempt + 1, error);
      await sleep(delay);
    }
  }
}
