"use client";

import { useLinkStatus } from "next/link";

/**
 * Inside a <Link>: a small spinner and "Loading…" while the navigation it started is pending, so a slow
 * first click (database waking up, D27) never looks frozen. Renders nothing otherwise.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span role="status" className="ml-1.5 inline-flex items-center gap-1 align-middle text-xs font-normal text-slate-500">
      <span aria-hidden className="inline-block size-3 animate-spin rounded-full border-2 border-slate-400 border-t-transparent motion-reduce:animate-none" />
      Loading…
    </span>
  );
}
