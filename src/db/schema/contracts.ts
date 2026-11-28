import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./core";

// Contract tracker (slice 10): signed contracts and their notice deadlines. The EUR value uses the rate stored with
// the contract (entered by the buyer), never a live rate. Archived contracts stay for the audit trail.

export const contracts = pgTable(
  "contracts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    supplier: text("supplier").notNull(),
    countryCode: text("country_code").notNull(),
    category: text("category").notNull(),
    annualValue: numeric("annual_value", { precision: 18, scale: 2 }).notNull(),
    currency: text("currency").notNull(),
    fxRatePerEur: numeric("fx_rate_per_eur", { precision: 18, scale: 6 }).notNull(),
    fxDate: date("fx_date").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    noticeDays: integer("notice_days").notNull(),
    autoRenewal: boolean("auto_renewal").notNull(),
    /** Months each automatic renewal runs for; set exactly when the contract renews automatically. */
    renewalTermMonths: integer("renewal_term_months"),
    archived: boolean("archived").notNull().default(false),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("contracts_country_check", sql`${t.countryCode} in ('CZ', 'SK', 'PL', 'RO', 'HR', 'ME', 'LT')`),
    check("contracts_dates_check", sql`${t.endDate} > ${t.startDate}`),
    check("contracts_notice_days_check", sql`${t.noticeDays} between 0 and 365`),
    check("contracts_value_check", sql`${t.annualValue} > 0 and ${t.fxRatePerEur} > 0`),
    // "is not null" is needed: a null term makes the first branch null, and a CHECK only rejects false.
    check(
      "contracts_renewal_check",
      sql`(${t.autoRenewal} and ${t.renewalTermMonths} is not null and ${t.renewalTermMonths} between 1 and 60) or (not ${t.autoRenewal} and ${t.renewalTermMonths} is null)`,
    ),
    index("contracts_end_date_idx").on(t.endDate),
  ],
);
