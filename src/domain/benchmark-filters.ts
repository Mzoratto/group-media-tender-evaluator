import { roleKey, type StoredBenchmark } from "./benchmark";

// Filters on the rate benchmarks page (D52). A role is one filter choice however its records capitalise it, and the
// choice matches all of them, as the median groups and the offer comparisons do (roleKey).

/** `country: "group"` selects group-level records (no country); `channelOrRole` is a channel or a role key. */
export type BenchmarkFilters = { metric?: string; country?: string; channelOrRole?: string; year?: number; kind?: string };

export function matchesFilters(r: StoredBenchmark & { kind: string }, f: BenchmarkFilters): boolean {
  return (
    (!f.metric || r.metric === f.metric) &&
    (!f.country || r.countryCode === (f.country === "group" ? null : f.country)) &&
    (!f.channelOrRole || r.channel === f.channelOrRole || (r.role !== null && roleKey(r.role) === roleKey(f.channelOrRole))) &&
    (!f.year || r.year === f.year) &&
    (!f.kind || r.kind === f.kind)
  );
}

/** The spelling most records use, for display ("Media planner" over one "media planner"); a tie keeps the first seen. */
export function statedRole(roles: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const r of roles) counts.set(r.trim(), (counts.get(r.trim()) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

/** One option per role: the value is the role key; the label is the spelling most records use. */
export function roleOptions(records: readonly { role: string | null }[]): [string, string][] {
  const byKey = new Map<string, string[]>();
  for (const r of records) {
    if (!r.role?.trim()) continue;
    byKey.set(roleKey(r.role), [...(byKey.get(roleKey(r.role)) ?? []), r.role]);
  }
  return [...byKey].map(([key, roles]): [string, string] => [key, statedRole(roles)]).sort((a, b) => a[1].localeCompare(b[1]));
}
