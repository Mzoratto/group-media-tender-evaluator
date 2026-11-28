import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { offerFields, users } from "./core";

// A comment on an offer field for procurement (after PR #20): roles that may not confirm or correct a figure that
// feeds the cost model say what they see instead. Anyone may comment on any field; comments change no value.

export const fieldComments = pgTable(
  "field_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    offerFieldId: uuid("offer_field_id")
      .notNull()
      .references(() => offerFields.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id),
    text: text("text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("field_comments_text_check", sql`length(trim(${t.text})) between 3 and 1000`), index("field_comments_field_idx").on(t.offerFieldId)],
);
