import { formatMoney, type CountryCost } from "@/domain/calc";
import { MISSING_REASON_LABELS } from "@/domain/labels";
import { FIELD_LABELS } from "@/domain/offer-fields";

function fieldLabel(field: string): string {
  if (field.startsWith("reference_cpm.")) return `Reference CPM ${field.slice("reference_cpm.".length).replace("_", " ")}`;
  return FIELD_LABELS[field] ?? field.replace(/_/g, " ");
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
      </ul>
    </details>
  );

  const notes =
    cost.notes.length > 0 ? (
      <ul className="mt-1 space-y-0.5 text-xs text-amber-800">
        {cost.notes.map((n) => (
          <li key={n.kind}>{n.text}</li>
        ))}
      </ul>
    ) : null;

  if (cost.status === "incomplete") {
    return (
      <div>
        <div className="font-semibold text-amber-800">Incomplete</div>
        <ul className="text-xs text-amber-800">
          {cost.missing.map((m) => (
            <li key={`${m.field}:${m.reason}`}>
              {fieldLabel(m.field)}: {MISSING_REASON_LABELS[m.reason] ?? m.reason}
            </li>
          ))}
        </ul>
        {notes}
        {breakdown}
      </div>
    );
  }

  return (
    <div>
      <div className="font-semibold tabular-nums">{formatMoney(cost.totalEur, "EUR")}</div>
      <div className="text-xs text-slate-500">{cost.eurFormula}</div>
      {notes}
      {breakdown}
    </div>
  );
}
