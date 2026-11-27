import type { BenchmarkBadge } from "@/db/queries/benchmarks";

const TONES: Record<BenchmarkBadge["tone"], string> = {
  above: "pill-warn",
  below: "pill-ok",
  at: "pill-ask",
  insufficient: "pill-ask",
};

/** The value against the group median: above (warn), below (ok), at or insufficient data (ask). */
export function BenchmarkBadges({ badges }: { badges: BenchmarkBadge[] | undefined }) {
  if (!badges || badges.length === 0) return null;
  return (
    <ul className="space-y-1" aria-label="Against the group benchmark">
      {badges.map((b) => (
        <li key={b.text} className={`pill pill-sentence block ${TONES[b.tone]}`}>
          {b.text}
        </li>
      ))}
    </ul>
  );
}
