import { Suspense } from "react";
import { getBlinding } from "@/db/queries/blinding";
import { getTenderStatusLabel } from "@/db/queries/memo";

async function StatusText({ tenderId, stage }: { tenderId: string; stage: string }) {
  // "Award approved: <option>" names the agencies of the option: blinded for scorers (D53).
  const [raw, { blinder }] = await Promise.all([getTenderStatusLabel(tenderId, stage), getBlinding(tenderId)]);
  const label = blinder.text(raw);
  const approved = label.startsWith("Award approved");
  const stale = label.includes("out of date");
  return <span className={`pill ${approved ? "pill-ok" : stale ? "pill-warn" : "pill-ask"}`}>{label}</span>;
}

/**
 * Tender status derived from the memo's approval (one source of truth). Streams in separately because
 * deriving it builds the memo; the tender lookup that can answer 404 has already run.
 */
export function TenderStatus({ tenderId, stage }: { tenderId: string; stage: string }) {
  return (
    <Suspense fallback={<span className="inline-block h-4 w-24 animate-pulse rounded-full bg-line align-middle motion-reduce:animate-none" aria-label="Loading status" />}>
      <StatusText tenderId={tenderId} stage={stage} />
    </Suspense>
  );
}
