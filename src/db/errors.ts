/** Drizzle wraps the pg error; its `cause` chain carries the code and the constraint name. */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  let e: unknown = error;
  while (e && typeof e === "object") {
    if ("code" in e && e.code === "23505" && "constraint" in e && e.constraint === constraint) return true;
    e = "cause" in e ? e.cause : null;
  }
  return false;
}
