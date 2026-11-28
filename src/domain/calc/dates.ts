// Calendar-date maths for the contract tracker (slice 10). Dates are ISO calendar dates (YYYY-MM-DD) with no time
// of day; arithmetic runs on UTC midnights, so no time zone or daylight saving change shifts a day. "Today" is
// decided by the caller (the Prague calendar date, src/lib/today.ts); tests pass it explicitly.

const DAY_MS = 86_400_000;

function utc(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export function addDays(date: string, days: number): string {
  return iso(utc(date) + days * DAY_MS);
}

/** Whole days from `from` to `to`: positive when `to` is later. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / DAY_MS);
}

/** Calendar months; a day the target month lacks becomes its last day (31 Jan + 1 month = 28 or 29 Feb). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return iso(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, lastDay)));
}

/** The last day notice can be given: the end date minus the notice period. */
export function noticeDeadline(endDate: string, noticeDays: number): string {
  return addDays(endDate, -noticeDays);
}

export type DeadlineBucket = "passed" | "within_90" | "within_180" | "later";
export const DEADLINE_BUCKETS: readonly DeadlineBucket[] = ["passed", "within_90", "within_180", "later"];

/** passed: before today; within_90: today to 90 days ahead; within_180: 91 to 180 days; later: beyond. */
export function deadlineBucket(deadline: string, today: string): DeadlineBucket {
  const days = daysBetween(today, deadline);
  if (days < 0) return "passed";
  if (days <= 90) return "within_90";
  if (days <= 180) return "within_180";
  return "later";
}

const calendarFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "12 Feb 2027". */
export function formatCalendarDate(date: string): string {
  return calendarFormat.format(new Date(utc(date)));
}
