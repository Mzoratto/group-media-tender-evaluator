import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { tenders, users } from "./core";
import { json } from "./json";

/** Who changed which value, the old and new value, and when. Append-only. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** Denormalised so the log stays readable even if a user is renamed. */
    userName: text("user_name").notNull(),
    tenderId: uuid("tender_id").references(() => tenders.id, { onDelete: "cascade" }),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    field: text("field").notNull(),
    oldValue: json("old_value"),
    newValue: json("new_value"),
    note: text("note"),
  },
  (t) => [index("audit_log_tender_at_idx").on(t.tenderId, t.at.desc()), index("audit_log_at_idx").on(t.at.desc())],
);
