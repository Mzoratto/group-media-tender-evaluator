import { Pool, type PoolClient, type PoolConfig } from "pg";
import { withRetry } from "./retry";

/** Backoff between connection attempts while a scaled-to-zero Neon compute wakes (D27). */
export const CONNECT_RETRY_DELAYS_MS = [300, 1000, 2000];

type ConnectCallback = (err: Error | undefined, client: PoolClient | undefined, done: (release?: unknown) => void) => void;

/**
 * A pg Pool whose connection attempts are retried on transient failures. pool.query() goes through
 * connect() as well, so plain queries and transactions both benefit. Queries themselves are never retried.
 */
export class RetryingPool extends Pool {
  constructor(config: PoolConfig, private readonly delaysMs: number[] = CONNECT_RETRY_DELAYS_MS) {
    // A hung connection attempt must fail so it can be retried.
    super({ connectionTimeoutMillis: 5_000, ...config });
  }

  connect(): Promise<PoolClient>;
  connect(callback: ConnectCallback): void;
  connect(callback?: ConnectCallback): Promise<PoolClient> | void {
    const attempt = withRetry(() => super.connect(), {
      delaysMs: this.delaysMs,
      onRetry: (n, error) => {
        const code = error instanceof Error && "code" in error ? String(error.code) : "timeout";
        console.warn(`database connection attempt ${n} failed (${code}); retrying`);
      },
    });
    if (!callback) return attempt;
    attempt.then(
      (client) => callback(undefined, client, (release) => client.release(release as boolean | Error | undefined)),
      (error: Error) => callback(error, undefined, () => {}),
    );
  }
}
