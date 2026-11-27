import { createHash } from "node:crypto";

/** Deterministic UUID (version 5 layout) from a seed key, so re-seeding upserts the same rows. */
export function seedUuid(key: string): string {
  const h = createHash("sha1").update(`gmte-seed:${key}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const hex = h.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Seed day as an ISO date (UTC) and helpers relative to it. All seed dates derive from this. */
export type SeedClock = { today: string; year: number; daysAgo: (days: number) => string };

export function seedClock(now = new Date()): SeedClock {
  const today = now.toISOString().slice(0, 10);
  return {
    today,
    year: now.getUTCFullYear(),
    daysAgo: (days) => new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10),
  };
}
