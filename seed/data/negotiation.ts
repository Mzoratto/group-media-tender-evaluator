import type { negotiationRevisions, negotiationRounds } from "@/db/schema";
import type { SeedClock } from "../ids";

// Seeded negotiation rounds on the main tender (slice 12). Revised figures stay "pending" (owner, slice 12): a confirmed
// one would change the main tender's totals, and the pinned figures must hold.

export type NegotiationSeed = {
  rounds: (typeof negotiationRounds.$inferInsert)[];
  revisions: (typeof negotiationRevisions.$inferInsert)[];
};

export function seedNegotiation(_clock: SeedClock): NegotiationSeed {
  return { rounds: [], revisions: [] };
}
