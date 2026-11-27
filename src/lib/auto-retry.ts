// When a page fails to load (typically a database that is still waking up), the error screen retries by
// itself a few times with a visible countdown, then offers a "Try again" button (D27). Pure schedule logic.

/** Seconds to wait before each automatic attempt. */
export const AUTO_RETRY_DELAYS_S = [3, 5, 8] as const;

/** A failure more than this long after the last attempt starts a fresh round. */
const FRESH_ROUND_MS = 60_000;

export type RetryLog = { attempts: number; lastAt: number | null };
export type RetryStep = { kind: "wait"; delayS: number; attempt: number; of: number } | { kind: "manual" };

export function nextStep(log: RetryLog, now: number): RetryStep {
  const attempts = log.lastAt !== null && now - log.lastAt > FRESH_ROUND_MS ? 0 : log.attempts;
  if (attempts >= AUTO_RETRY_DELAYS_S.length) return { kind: "manual" };
  return { kind: "wait", delayS: AUTO_RETRY_DELAYS_S[attempts], attempt: attempts + 1, of: AUTO_RETRY_DELAYS_S.length };
}

export function recordAttempt(log: RetryLog, now: number): RetryLog {
  const attempts = log.lastAt !== null && now - log.lastAt > FRESH_ROUND_MS ? 0 : log.attempts;
  return { attempts: attempts + 1, lastAt: now };
}
