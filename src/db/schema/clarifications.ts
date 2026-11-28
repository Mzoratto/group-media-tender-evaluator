import { sql } from "drizzle-orm";
import { check, date, index, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { offers, tenders, users } from "./core";

// Clarifications log (slice 12, owner's answer): two kinds.
// - bidder_question: a bidder's question about the tender. Its answer is recorded as sent to every admitted bidder
//   (every offer in the tender when the answer is recorded; nothing is excluded automatically, D51).
// - request_to_bidder: the buyer's question to one bidder about its own offer (for example a "not stated" field).
//   It goes to that bidder only; the reply comes back as a revised figure (negotiation_revisions.clarification_id)
//   that needs a source and a person's confirmation.
// Legal topics carry "Needs Legal review"; only the Legal role records their answer, and the app states no law.

export const clarifications = pgTable(
  "clarifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    /** request_to_bidder: the bidder asked. bidder_question: the bidder who asked (kept, never shown to others). */
    offerId: uuid("offer_id").references(() => offers.id, { onDelete: "cascade" }),
    topic: text("topic").notNull(),
    question: text("question").notNull(),
    askedOn: date("asked_on").notNull(),
    /** For a request made from a "not stated" field: which one. */
    fieldKey: text("field_key"),
    countryCode: text("country_code"),
    answer: text("answer"),
    answeredBy: uuid("answered_by").references(() => users.id),
    answeredOn: date("answered_on"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("clarifications_kind_check", sql`${t.kind} in ('bidder_question', 'request_to_bidder')`),
    check("clarifications_topic_check", sql`${t.topic} in ('commercial', 'technical', 'legal')`),
    check("clarifications_request_offer_check", sql`${t.kind} <> 'request_to_bidder' or ${t.offerId} is not null`),
    check("clarifications_field_check", sql`${t.fieldKey} is null or ${t.kind} = 'request_to_bidder'`),
    check("clarifications_question_check", sql`length(trim(${t.question})) > 0`),
    check(
      "clarifications_answer_check",
      sql`(${t.answer} is null and ${t.answeredBy} is null and ${t.answeredOn} is null) or (length(trim(${t.answer})) > 0 and ${t.answeredBy} is not null and ${t.answeredOn} is not null)`,
    ),
    index("clarifications_tender_idx").on(t.tenderId),
  ],
);

/** Who a clarification went to and when: every admitted bidder for an answered bidder question, the one bidder for a request. */
export const clarificationRecipients = pgTable(
  "clarification_recipients",
  {
    clarificationId: uuid("clarification_id")
      .notNull()
      .references(() => clarifications.id, { onDelete: "cascade" }),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offers.id, { onDelete: "cascade" }),
    sentOn: date("sent_on").notNull(),
  },
  (t) => [primaryKey({ columns: [t.clarificationId, t.offerId] })],
);
