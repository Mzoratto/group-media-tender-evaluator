import { formatMoney, formatPct } from "@/domain/calc";
import { countryName } from "@/domain/countries";
import type { OfferNegotiationFigures, Saving, ScopeTotal } from "@/domain/negotiation";

// Savings against an agency's own first offer (slice 12), as the Negotiation page and the workspace drawer show them.

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

export function totalText(t: Extract<ScopeTotal, { ok: true }>): string {
  return t.local && t.local.currency !== "EUR" ? `${formatMoney(t.local.amount, t.local.currency)} / ${formatMoney(t.eur, "EUR")}` : formatMoney(t.eur, "EUR");
}

/** "79,460.39 EUR (0.77%)"; in a country view "1,234.00 CZK / 49.36 EUR (0.77%)". */
export function savingText(s: Extract<Saving, { comparable: true }>): string {
  const amount =
    s.local && s.local.currency !== "EUR" ? `${formatMoney(s.local.saving, s.local.currency)} / ${formatMoney(s.savingEur, "EUR")}` : formatMoney(s.savingEur, "EUR");
  return `${amount} (${formatPct(s.savingPct, 2)})`;
}

/** Saving against the agency's own first offer, and (with `showPreview`) the preview of its pending revised figures. */
export function SavingBlock({ figures, country, showPreview }: { figures: OfferNegotiationFigures; country: string | null; showPreview: boolean }) {
  const where = country ? ` in ${countryName(country)}` : "";
  const { saving, current } = figures;
  const preview = showPreview ? figures.preview : null;
  return (
    <div className="space-y-2">
      <p className="label-caps text-muted">Saving against the first offer{where} · expected scenario</p>
      {!figures.hasConfirmed ? (
        <p className="text-sm">
          No confirmed revisions yet: the current offer is the first offer
          {current.ok ? `, total${where} ${totalText(current)}.` : "."}
        </p>
      ) : saving.comparable ? (
        <div className="space-y-1">
          <p className="text-lg font-black tabular-nums">Saving {savingText(saving)}</p>
          <p className="text-xs text-muted">{saving.formula}</p>
        </div>
      ) : (
        <p className="text-sm">
          <span className="pill pill-warn">Not comparable</span> <span className="text-warn-fg">{saving.reason}</span>
        </p>
      )}
      {preview && (
        <div className="space-y-1 rounded-control bg-subtle p-3 text-sm" data-testid="revision-preview">
          <p className="font-bold">
            {preview.total.ok
              ? `If confirmed: total${where} ${totalText(preview.total)}` +
                (preview.saving.comparable ? `, saving ${savingText(preview.saving)} against the first offer.` : ".")
              : `If confirmed: ${preview.total.reason}.`}
          </p>
          {preview.saving.comparable && <p className="text-xs text-muted">{preview.saving.formula}</p>}
          {preview.total.ok && !preview.saving.comparable && <p className="text-xs text-muted">{preview.saving.reason}</p>}
          <p className="text-xs text-muted">
            Preview of {plural(preview.pendingCount, "revised figure")} waiting for confirmation. It changes no total until a person confirms.
          </p>
        </div>
      )}
    </div>
  );
}
