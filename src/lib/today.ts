/** Today's calendar date (YYYY-MM-DD) in the group's home time zone. */
export function todayInPrague(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
