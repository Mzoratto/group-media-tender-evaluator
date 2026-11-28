import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { offers, tenders, users } from "./core";

/**
 * Every live LLM call the app makes (slice 09 follow-up): which step, which model, the tokens the provider reported.
 * A call whose answer arrived but could not be used (cut off, not JSON, wrong shape) is kept with succeeded = false;
 * a call the provider refused reports no usage and is not here. The offer is null when the call did not end in a
 * saved offer (an upload that failed after a call); deleting an offer keeps its calls, unlinked.
 */
export const llmCalls = pgTable(
  "llm_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    offerId: uuid("offer_id").references(() => offers.id, { onDelete: "set null" }),
    purpose: text("purpose").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    succeeded: boolean("succeeded").notNull(),
    userId: uuid("user_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("llm_calls_offer_idx").on(t.offerId),
    check("llm_calls_purpose_check", sql`${t.purpose} in ('fields', 'flags', 'suggest_score')`),
    check("llm_calls_tokens_check", sql`${t.inputTokens} >= 0 and ${t.outputTokens} >= 0`),
  ],
);
