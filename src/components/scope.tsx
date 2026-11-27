/**
 * What a country view (D41, D45) does not filter, with what it belongs to:
 * - "group": exists at group level: group totals, award scenarios, the memo, fees quoted for the whole group.
 * - "offer": an offer's own terms, flags and document, shown with that offer in every country it covers.
 * - "tender": the tender's own terms and settings.
 */
export type Scope = "group" | "offer" | "tender";

const LABELS: Record<Scope, string> = {
  group: "Group level",
  offer: "Whole offer",
  tender: "Whole tender",
};

const NOTES: Record<Scope, string> = {
  group: "Group level · all countries",
  offer: "Whole offer · applies in every country the offer covers",
  tender: "Whole tender · all countries",
};

export const scopeLabel = (scope: Scope): string => LABELS[scope];

/** A block that a country view keeps unfiltered, labelled; in the all-countries view it renders its content as is. */
export function ScopeBlock({ scope, active, children }: { scope: Scope; active: boolean; children: React.ReactNode }) {
  if (!active) return <>{children}</>;
  return (
    <div data-scope={scope} className="space-y-2 rounded-lg border border-dashed border-slate-300 p-3 print:space-y-0 print:border-0 print:p-0">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500 print:hidden">{NOTES[scope]}</p>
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
