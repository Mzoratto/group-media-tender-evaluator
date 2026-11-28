import { seedDatabase, type SeedOptions, type SeedSummary } from "./seed";

// The demo reset (slice 13, D25): every demo table emptied and re-seeded in one transaction, dates re-anchored to the
// reset day. Readers see the previous data until it commits; a failure changes nothing. Never touches the schema.

/** Postgres "lock_not_available": a visitor's save held a lock longer than the reset's lock timeout. */
function isLockTimeout(error: unknown): boolean {
  let e: unknown = error;
  while (e && typeof e === "object") {
    if ("code" in e && e.code === "55P03") return true;
    e = "cause" in e ? e.cause : null;
  }
  return false;
}

/** Resets the database at `directUrl` (a direct, unpooled connection). Retries once after a lock timeout. */
export async function resetDemo(directUrl: string, now = new Date(), options: Omit<SeedOptions, "clear"> = {}): Promise<SeedSummary> {
  try {
    return await seedDatabase(directUrl, now, { ...options, clear: true });
  } catch (error) {
    if (!isLockTimeout(error)) throw error;
    return seedDatabase(directUrl, now, { ...options, clear: true });
  }
}
