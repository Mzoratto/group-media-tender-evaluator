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

/**
 * A contract flag suggested by the flags model (slice 09, D29). The code rules stay the source of flags; a person
 * confirms or dismisses each suggestion with a reason (audited). Whether it agrees with the fields is computed.
 */
export const offerFlagSuggestions = pgTable(
  "offer_flag_suggestions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offers.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    countryCode: text("country_code"),
    quote: text("quote"),
    location: text("location"),
    /** verified: quote found in the document; unverified: not found; not_stated: a flag about silence, no quote. */
    verification: text("verification").notNull(),
    /** The model's one-sentence reason. */
    reason: text("reason").notNull(),
    model: text("model"),
    sourceLabel: text("source_label").notNull(),
    status: text("status").notNull().default("pending"),
    /** The person's reason for confirming or dismissing. */
    decisionReason: text("decision_reason"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [
    index("offer_flag_suggestions_offer_idx").on(t.offerId),
    check("offer_flag_suggestions_status_check", sql`${t.status} in ('pending', 'confirmed', 'dismissed')`),
    check("offer_flag_suggestions_verification_check", sql`${t.verification} in ('verified', 'unverified', 'not_stated')`),
    check("offer_flag_suggestions_decision_check", sql`(${t.status} = 'pending') = (${t.decidedBy} is null)`),
  ],
);
