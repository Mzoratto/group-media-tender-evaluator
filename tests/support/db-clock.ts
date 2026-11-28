import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * The database's current time, for tests that look for rows written "since" a moment. Audit rows are stamped with the
 * database's now(); a local `new Date()` can be tens of milliseconds ahead of that clock, which hides rows written
 * right after it. Truncated to milliseconds, so it is never later than a row stamped afterwards.
 */
export async function dbNow(): Promise<Date> {
  const result = await db.execute<{ now: Date | string }>(sql`select clock_timestamp() as now`);
  return new Date(result.rows[0].now);
}
