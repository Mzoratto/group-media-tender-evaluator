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
            className={`inline-flex size-5 items-center justify-center rounded-full text-label font-extrabold ${
              meta?.flag ? "bg-warn-bg text-warn-fg" : "bg-ask-bg text-ask-fg"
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
  if (!cost) return <span className="text-sm text-muted">Not in this offer</span>;

  const breakdown = (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer text-muted hover:text-ink">Breakdown ({cost.currency})</summary>
      <ul className="mt-1 space-y-1">
        {cost.lines.map((line) => (
          <li key={line.key}>
            <div className="flex justify-between gap-3">
              <span>{line.label}</span>
              <span className="tabular-nums">{formatMoney(line.amount, line.currency)}</span>
            </div>
            <div className="text-muted">{line.formula}</div>
          </li>
        ))}
        {cost.status === "complete" && (
          <li className="flex justify-between gap-3 border-t border-line pt-1 font-bold">
            <span>Total</span>
            <span className="tabular-nums">{formatMoney(cost.totalLocal, cost.currency)}</span>
          </li>
        )}
        {cost.notes.map((n) => (
          <li key={n.kind} className="text-warn-fg">
            {n.text}
          </li>
        ))}
      </ul>
    </details>
  );

  if (cost.status === "incomplete") {
    return (
      <div>
        <div className="font-extrabold text-warn-fg">
          Incomplete
          <NoteMarkers cost={cost} />
        </div>
        <ul className="text-xs text-warn-fg">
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
      <div className="font-extrabold tabular-nums">
        {formatMoney(cost.totalEur, "EUR")}
        <NoteMarkers cost={cost} />
      </div>
      <div className="text-xs text-muted">{cost.eurFormula}</div>
      {breakdown}
    </div>
  );
}
