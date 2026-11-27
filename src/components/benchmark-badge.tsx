import type { BenchmarkBadge } from "@/db/queries/benchmarks";

const TONES: Record<BenchmarkBadge["tone"], string> = {
  above: "bg-amber-50 text-amber-950 ring-amber-200",
  below: "bg-emerald-50 text-emerald-900 ring-emerald-200",
  at: "bg-slate-50 text-slate-800 ring-slate-200",
  insufficient: "bg-slate-100 text-slate-600 ring-slate-200",
};

/** The value against the group median: above (amber), below (green), at, insufficient data (grey). */
export function BenchmarkBadges({ badges }: { badges: BenchmarkBadge[] | undefined }) {
  if (!badges || badges.length === 0) return null;
  return (
    <ul className="space-y-1" aria-label="Against the group benchmark">
      {badges.map((b) => (
        <li key={b.text} className={`rounded px-1.5 py-0.5 text-xs ring-1 ring-inset ${TONES[b.tone]}`}>
          {b.text}
        </li>
      ))}
    </ul>
  );
}
