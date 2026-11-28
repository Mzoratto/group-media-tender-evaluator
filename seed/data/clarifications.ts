import type { clarificationRecipients, clarifications } from "@/db/schema";
import type { SeedClock } from "../ids";

// Three seeded clarifications on the main tender (slice 12).

export type ClarificationSeed = {
  clarifications: (typeof clarifications.$inferInsert)[];
  recipients: (typeof clarificationRecipients.$inferInsert)[];
};

export function seedClarifications(_clock: SeedClock): ClarificationSeed {
  return { clarifications: [], recipients: [] };
}
