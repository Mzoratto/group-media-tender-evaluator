/**
 * Shown while a page's data loads, including while a scaled-to-zero database wakes up (D27).
 * Trade-off: because this boundary also wraps the tender layout, an unknown tender shows "Tender not found"
 * with HTTP 200 (and a noindex tag) instead of 404, as the response has started streaming.
 */
export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true">
      <p role="status" aria-live="polite" className="text-sm text-slate-600">
        Loading… If the demo database has been idle, waking it can take a few seconds.
      </p>
      <div className="h-7 w-72 max-w-full animate-pulse rounded bg-slate-200" />
      <div className="h-4 w-96 max-w-full animate-pulse rounded bg-slate-200" />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="h-28 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-28 animate-pulse rounded-lg bg-slate-200" />
      </div>
    </div>
  );
}
