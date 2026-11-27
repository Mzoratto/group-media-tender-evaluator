import { sql } from "drizzle-orm";
import { check, date, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { offers, tenders, users } from "./core";

/** Evaluation criteria per tender (slice 05). Weights sum to 100; exactly one price formula (checked in code). */
export const criteria = pgTable(
  "criteria",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull(),
    kind: text("kind").notNull(),
    method: text("method").notNull(),
    weight: integer("weight").notNull(),
    sort: integer("sort").notNull(),
    /** D50: the day the criteria were fixed; "fixed before offers were opened" only when before every offer received. */
    fixedOn: date("fixed_on", { mode: "string" }).notNull(),
  },
  (t) => [
    check("criteria_kind_check", sql`${t.kind} in ('commercial', 'quality')`),
    check("criteria_method_check", sql`${t.method} in ('price_formula', 'hand_scored')`),
    check("criteria_weight_check", sql`${t.weight} between 0 and 100`),
  ],
);

/** One person's score for one offer (agency in this tender) and criterion; applies to all its countries (D4). */
export const scores = pgTable(
  "scores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offers.id, { onDelete: "cascade" }),
    criterionId: uuid("criterion_id")
      .notNull()
      .references(() => criteria.id, { onDelete: "cascade" }),
    scorerId: uuid("scorer_id")
      .notNull()
      .references(() => users.id),
    score: integer("score").notNull(),
    comment: text("comment").notNull(),
    /** Set when this score came from resolving a suggestion. */
    suggestionId: uuid("suggestion_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("scores_offer_criterion_scorer_unique").on(t.offerId, t.criterionId, t.scorerId),
    check("scores_score_check", sql`${t.score} between 1 and 5`),
    check("scores_comment_check", sql`length(${t.comment}) between 10 and 1000`),
  ],
);

/** An LLM (or saved) score suggestion. It never counts until a person accepts or changes it. */
export const scoreSuggestions = pgTable(
  "score_suggestions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offers.id, { onDelete: "cascade" }),
    criterionId: uuid("criterion_id")
      .notNull()
      .references(() => criteria.id, { onDelete: "cascade" }),
    suggestedScore: integer("suggested_score").notNull(),
    reasoning: text("reasoning").notNull(),
    sourceLabel: text("source_label").notNull(),
    model: text("model"),
    status: text("status").notNull().default("pending"),
    resolvedBy: uuid("resolved_by").references(() => users.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    finalScore: integer("final_score"),
    finalComment: text("final_comment"),
  },
  (t) => [
    check("score_suggestions_status_check", sql`${t.status} in ('pending', 'accepted', 'changed')`),
    check("score_suggestions_suggested_check", sql`${t.suggestedScore} between 1 and 5`),
  ],
);
