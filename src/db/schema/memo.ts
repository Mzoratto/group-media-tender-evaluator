import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { tenders, users } from "./core";
import { json } from "./json";

/**
 * Named approvals of the recommendation memo (slice 06). Append-only: a new approval after inputs change is a
 * new row. `memo_hash` is the hash of the memo as approved; when the current memo hashes differently the
 * approval is out of date, and `snapshot` keeps the approved version viewable.
 */
export const memoApprovals = pgTable(
  "memo_approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    optionId: text("option_id").notNull(),
    optionLabel: text("option_label").notNull(),
    approvedBy: uuid("approved_by")
      .notNull()
      .references(() => users.id),
    approvedByName: text("approved_by_name").notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }).notNull().defaultNow(),
    comment: text("comment").notNull(),
    memoHash: text("memo_hash").notNull(),
    snapshot: json("snapshot").notNull(),
  },
  (t) => [
    check("memo_approvals_comment_check", sql`length(${t.comment}) between 10 and 1000`),
    index("memo_approvals_tender_idx").on(t.tenderId, t.approvedAt.desc()),
  ],
);

/**
 * Procurement proposals for the memo: a person's proposed option with reasons. Append-only; the latest row is
 * the current proposal. Part of the memo, so changing it after approval makes the approval out of date.
 */
export const memoProposals = pgTable(
  "memo_proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    optionId: text("option_id").notNull(),
    optionLabel: text("option_label").notNull(),
    reasons: text("reasons").notNull(),
    proposedBy: uuid("proposed_by")
      .notNull()
      .references(() => users.id),
    proposedByName: text("proposed_by_name").notNull(),
    proposedAt: timestamp("proposed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("memo_proposals_reasons_check", sql`length(${t.reasons}) between 10 and 3000`),
    index("memo_proposals_tender_idx").on(t.tenderId, t.proposedAt.desc()),
  ],
);