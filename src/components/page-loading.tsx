/**
 * Shown while a page's data loads, including while a scaled-to-zero database wakes up (D27).
 * Used by route-level loading.tsx files that sit *below* any lookup that may answer 404: a loading
 * boundary starts streaming, and streaming fixes the HTTP status at 200.
 */
export function PageLoading() {
  return (
    <div className="space-y-4" aria-busy="true">
      <p role="status" aria-live="polite" className="text-sm text-slate-600">
        Loading… If the demo database has been idle, waking it can take a few seconds.
      </p>
      <div className="h-7 w-72 max-w-full animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
      <div className="h-4 w-96 max-w-full animate-pulse rounded bg-slate-200 motion-reduce:animate-none" />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="h-28 animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none" />
        <div className="h-28 animate-pulse rounded-lg bg-slate-200 motion-reduce:animate-none" />
      </div>
    </div>
  );
}
