import { Suspense } from "react";
import { getTenderStatusLabel } from "@/db/queries/memo";

async function StatusText({ tenderId, stage }: { tenderId: string; stage: string }) {
  const label = await getTenderStatusLabel(tenderId, stage);
  const approved = label.startsWith("Award approved");
  const stale = label.includes("out of date");
  return (
    <span className={approved ? "font-medium text-emerald-800" : stale ? "font-medium text-red-800" : undefined}>{label}</span>
  );
}

/**
 * Tender status derived from the memo's approval (one source of truth). Streams in separately because
 * deriving it builds the memo; the tender lookup that can answer 404 has already run.
 */
export function TenderStatus({ tenderId, stage }: { tenderId: string; stage: string }) {
  return (
    <Suspense fallback={<span className="inline-block h-3 w-24 animate-pulse rounded bg-slate-200 align-middle motion-reduce:animate-none" aria-label="Loading status" />}>
      <StatusText tenderId={tenderId} stage={stage} />
    </Suspense>
  );
}
