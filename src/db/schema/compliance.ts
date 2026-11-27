import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { offers, tenders, users } from "./core";
import { json } from "./json";

/** Country checklists maintained by Legal (slice 04). Seeded items are placeholders, never rules. */
export const checklistItems = pgTable(
  "checklist_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    countryCode: text("country_code").notNull(),
    topic: text("topic").notNull(),
    text: text("text").notNull(),
    /** True while the text starts with "Placeholder:". */
    isPlaceholder: boolean("is_placeholder").notNull(),
    archived: boolean("archived").notNull().default(false),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("checklist_items_topic_check", sql`${t.topic} in ('gambling_advertising', 'sponsorship')`),
    check("checklist_items_text_check", sql`length(${t.text}) between 5 and 300`),
    index("checklist_items_country_idx").on(t.countryCode, t.topic),
  ],
);

/**
 * Legal review status of one flag or checklist item for one offer. Flags are computed, not stored, so a
 * flag is addressed by its key ("<type>:<country or group>"); a checklist item by its id.
 */
export const reviewItems = pgTable(
  "review_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offers.id, { onDelete: "cascade" }),
    subjectType: text("subject_type").notNull(),
    subjectKey: text("subject_key").notNull(),
    status: text("status").notNull(),
    note: text("note"),
    /** What was reviewed: the flag's field value (or null) and quote, or a checklist item's text as the quote. */
    reviewedValue: json("reviewed_value"),
    reviewedQuote: text("reviewed_quote"),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("review_items_subject_unique").on(t.offerId, t.subjectType, t.subjectKey),
    check("review_items_subject_type_check", sql`${t.subjectType} in ('flag', 'checklist_item')`),
    check("review_items_status_check", sql`${t.status} in ('needs_legal_review', 'reviewed_by_legal')`),
  ],
);
