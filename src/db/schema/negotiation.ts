import { sql } from "drizzle-orm";
import { check, date, index, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { clarifications } from "./clarifications";
import { offerFields, offers, tenders, users } from "./core";
import { json } from "./json";

// Negotiation (slice 12). A round records what the buyer asked one agency and when; a revision is one revised figure
// for one of that offer's fields, with its source. A revision changes nothing until a person confirms it: then the
// new value goes into the offer field (old value kept here and in the audit log) and every total follows.
// A revision comes from a round or from the reply to a clarification request to that bidder (owner, slice 12).

export const negotiationRounds = pgTable(
  "negotiation_rounds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offers.id, { onDelete: "cascade" }),
    roundNo: integer("round_no").notNull(),
    requestedOn: date("requested_on").notNull(),
    /** Written by a person; checked before saving: nothing of another bidder's (D62). */
    requestText: text("request_text").notNull(),
    loggedBy: uuid("logged_by")
      .notNull()
      .references(() => users.id),
    replyReceivedOn: date("reply_received_on"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("negotiation_rounds_offer_round_unique").on(t.offerId, t.roundNo),
    check("negotiation_rounds_round_no_check", sql`${t.roundNo} >= 1`),
    check("negotiation_rounds_request_check", sql`length(trim(${t.requestText})) > 0`),
    check("negotiation_rounds_reply_check", sql`${t.replyReceivedOn} is null or ${t.replyReceivedOn} >= ${t.requestedOn}`),
    index("negotiation_rounds_tender_idx").on(t.tenderId),
  ],
);

export const negotiationRevisions = pgTable(
  "negotiation_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roundId: uuid("round_id").references(() => negotiationRounds.id, { onDelete: "cascade" }),
    clarificationId: uuid("clarification_id").references(() => clarifications.id, { onDelete: "cascade" }),
    offerFieldId: uuid("offer_field_id")
      .notNull()
      .references(() => offerFields.id, { onDelete: "cascade" }),
    /** The field's value when the revision was logged; replaced by the value it replaced when confirmed. */
    oldValue: json("old_value"),
    newValue: json("new_value").notNull(),
    sourceKind: text("source_kind").notNull(),
    /** The document (name and page) or the note the figure comes from. */
    sourceLabel: text("source_label").notNull(),
    status: text("status").notNull().default("pending"),
    loggedBy: uuid("logged_by")
      .notNull()
      .references(() => users.id),
    loggedAt: timestamp("logged_at", { withTimezone: true }).notNull().defaultNow(),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
  },
  (t) => [
    check("negotiation_revisions_origin_check", sql`(${t.roundId} is null) <> (${t.clarificationId} is null)`),
    check("negotiation_revisions_source_kind_check", sql`${t.sourceKind} in ('document', 'note')`),
    check("negotiation_revisions_source_label_check", sql`length(trim(${t.sourceLabel})) > 0`),
    check("negotiation_revisions_status_check", sql`${t.status} in ('pending', 'confirmed', 'rejected')`),
    check(
      "negotiation_revisions_decision_check",
      sql`(${t.status} = 'pending' and ${t.decidedBy} is null and ${t.decidedAt} is null) or (${t.status} <> 'pending' and ${t.decidedBy} is not null and ${t.decidedAt} is not null)`,
    ),
    check("negotiation_revisions_reject_note_check", sql`${t.status} <> 'rejected' or length(trim(coalesce(${t.decisionNote}, ''))) > 0`),
    /** One pending revision per field at a time: a second one would make "which figure" ambiguous. */
    uniqueIndex("negotiation_revisions_one_pending_idx").on(t.offerFieldId).where(sql`${t.status} = 'pending'`),
    index("negotiation_revisions_round_idx").on(t.roundId),
  ],
);
