/**
 * In a country view (D41), wraps what is computed across countries or stated once per offer: it stays visible,
 * labelled "Group level", never silently filtered. In the all-countries view it renders its content as is.
 */
export function GroupLevel({ active, children }: { active: boolean; children: React.ReactNode }) {
  if (!active) return <>{children}</>;
  return (
    <div data-scope="group" className="space-y-2 rounded-lg border border-dashed border-slate-300 p-3 print:space-y-0 print:border-0 print:p-0">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500 print:hidden">Group level · not filtered by country</p>
      {children}
    </div>
  );
}

/** Shown when `?country=` named a country the tender does not cover. */
export function CountryNote({ note }: { note?: string }) {
  if (!note) return null;
  return (
    <p role="status" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
      {note}
    </p>
  );
}
