import { sql } from "drizzle-orm";
import { check, date, integer, numeric, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { agencies, tenders, users } from "./core";

// E-auction log (slice 12): a reverse e-auction that ran in an external tool, recorded round by round. No live
// bidding engine. Savings = lowest opening bid − winning final bid. One auction per tender.

export const auctions = pgTable(
  "auctions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .unique()
      .references(() => tenders.id, { onDelete: "cascade" }),
    lot: text("lot").notNull(),
    currency: text("currency").notNull(),
    heldOn: date("held_on").notNull(),
    status: text("status").notNull().default("draft"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    closedBy: uuid("closed_by").references(() => users.id),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("auctions_currency_check", sql`${t.currency} in ('CZK', 'PLN', 'RON', 'EUR')`),
    check("auctions_status_check", sql`${t.status} in ('draft', 'closed')`),
    check("auctions_lot_check", sql`length(trim(${t.lot})) > 0`),
    check("auctions_closed_check", sql`(${t.status} = 'closed') = (${t.closedBy} is not null and ${t.closedAt} is not null)`),
  ],
);

export const auctionParticipants = pgTable(
  "auction_participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    auctionId: uuid("auction_id")
      .notNull()
      .references(() => auctions.id, { onDelete: "cascade" }),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id),
  },
  (t) => [unique("auction_participants_unique").on(t.auctionId, t.agencyId)],
);

export const auctionBids = pgTable(
  "auction_bids",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    auctionId: uuid("auction_id")
      .notNull()
      .references(() => auctions.id, { onDelete: "cascade" }),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => auctionParticipants.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
    /** Required when a bid is higher than the participant's previous one (a reverse auction normally only goes down). */
    note: text("note"),
  },
  (t) => [
    unique("auction_bids_participant_round_unique").on(t.participantId, t.round),
    check("auction_bids_round_check", sql`${t.round} >= 1`),
    check("auction_bids_amount_check", sql`${t.amount} > 0`),
  ],
);
