import { formatMoney, type CountryCost } from "@/domain/calc";
import { COST_NOTE_LABELS, MISSING_REASON_LABELS } from "@/domain/labels";
import { FIELD_LABELS } from "@/domain/offer-fields";

function fieldLabel(field: string): string {
  if (field.startsWith("reference_cpm.")) return `Reference CPM ${field.slice("reference_cpm.".length).replace("_", " ")}`;
  return FIELD_LABELS[field] ?? field.replace(/_/g, " ");
}

/** Small per-cell markers; the full note is stated once in the column header and in the breakdown. */
function NoteMarkers({ cost }: { cost: CountryCost }) {
  if (cost.notes.length === 0) return null;
  return (
    <span className="ml-1 inline-flex gap-0.5 align-middle">
      {cost.notes.map((n) => {
        const meta = COST_NOTE_LABELS[n.kind];
        return (
          <span
            key={n.kind}
            role="img"
            aria-label={meta?.label ?? n.kind}
            title={n.text}
            className={`inline-flex size-4 items-center justify-center rounded-full text-[10px] font-bold ${
              meta?.flag ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600"
            }`}
          >
            {meta?.flag ? "!" : "i"}
          </span>
        );
      })}
    </span>
  );
}

/** One offer in one country: EUR total with formula and rate beside it, breakdown on demand. */
export function CostCell({ cost }: { cost: CountryCost | undefined }) {
  if (!cost) return <span className="text-sm text-slate-400">Not in this offer</span>;

  const breakdown = (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer text-slate-600 hover:text-slate-900">Breakdown ({cost.currency})</summary>
      <ul className="mt-1 space-y-1">
        {cost.lines.map((line) => (
          <li key={line.key}>
            <div className="flex justify-between gap-3">
              <span>{line.label}</span>
              <span className="tabular-nums">{formatMoney(line.amount, line.currency)}</span>
            </div>
            <div className="text-slate-500">{line.formula}</div>
          </li>
        ))}
        {cost.status === "complete" && (
          <li className="flex justify-between gap-3 border-t border-slate-200 pt-1 font-medium">
            <span>Total</span>
            <span className="tabular-nums">{formatMoney(cost.totalLocal, cost.currency)}</span>
          </li>
        )}
        {cost.notes.map((n) => (
          <li key={n.kind} className="text-amber-800">
            {n.text}
          </li>
        ))}
      </ul>
    </details>
  );

  if (cost.status === "incomplete") {
    return (
      <div>
        <div className="font-semibold text-amber-800">
          Incomplete
          <NoteMarkers cost={cost} />
        </div>
        <ul className="text-xs text-amber-800">
          {cost.missing.map((m) => (
            <li key={`${m.field}:${m.reason}`}>
              {fieldLabel(m.field)}: {MISSING_REASON_LABELS[m.reason] ?? m.reason}
            </li>
          ))}
        </ul>
        {breakdown}
      </div>
    );
  }

  return (
    <div>
      <div className="font-semibold tabular-nums">
        {formatMoney(cost.totalEur, "EUR")}
        <NoteMarkers cost={cost} />
      </div>
      <div className="text-xs text-slate-500">{cost.eurFormula}</div>
      {breakdown}
    </div>
  );
}
