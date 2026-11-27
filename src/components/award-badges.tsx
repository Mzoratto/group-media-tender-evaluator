import type Decimal from "decimal.js";
import { compareBestToNext, formatMoney, formatScore, type BestComparison, type BestMixSaving, type ScenarioResult, type ScoreComparison } from "@/domain/calc";
import { BASE_COUNTRY, BASE_NETWORK, effectivelyEqualOnScoreText, effectivelyEqualText, gapText } from "@/lib/near-tie-text";

/** Best group-wide network against the next one (D24), keyed by offer id. */
export function networkComparison(results: ScenarioResult[], tolerancePct: Decimal): BestComparison | null {
  return compareBestToNext(
    results.flatMap((r) => (r.kind === "network_alone" && r.offerId && r.totalEur ? [{ id: r.offerId, total: r.totalEur }] : [])),
    tolerancePct,
  );
}

/** On a network's card: "Cheapest group-wide network" with the gap, or "Effectively equal" below the tolerance. */
export function NetworkBadge({
  offerId,
  comparison,
  labelOf,
}: {
  offerId: string;
  comparison: BestComparison | null;
  labelOf: (offerId: string) => string;
}) {
  if (!comparison || comparison.kind === "only") return null;
  const involved = offerId === comparison.bestId || offerId === comparison.nextId;
  if (comparison.kind === "near_tie") {
    if (!involved) return null;
    const other = offerId === comparison.bestId ? comparison.nextId : comparison.bestId;
    return (
      <div className="mt-1 space-y-0.5">
        <div className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800">
          {effectivelyEqualText(comparison.diffPct, BASE_NETWORK)}
        </div>
        <div className="text-xs text-slate-600">
          with {labelOf(other)}: {formatMoney(comparison.diffEur, "EUR")} difference
        </div>
      </div>
    );
  }
  if (offerId !== comparison.bestId) return null;
  return (
    <div className="mt-1 space-y-0.5">
      <div className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-900">
        Cheapest group-wide network
      </div>
      <div className="text-xs text-slate-600">
        {labelOf(comparison.nextId)} is {gapText(comparison.diffEur, comparison.diffPct)} above {BASE_NETWORK}
      </div>
    </div>
  );
}

/** On the best-mix card: the saving against the cheaper network, or "Effectively equal" below the tolerance. */
export function MixVsNetwork({
  saving,
  againstLabel,
  tolerancePct,
}: {
  saving: BestMixSaving | null;
  againstLabel: string | undefined;
  tolerancePct: Decimal;
}) {
  if (!saving || !againstLabel) return null;
  const pct = saving.savingPct.abs();
  if (saving.savingEur.isZero() || pct.lessThan(tolerancePct)) {
    return (
      <div className="mt-1 text-xs font-medium text-slate-800">
        {effectivelyEqualText(pct, BASE_NETWORK)} ({againstLabel}): {formatMoney(saving.savingEur.abs(), "EUR")} difference
      </div>
    );
  }
  return (
    <div className={`mt-1 text-xs font-medium ${saving.savingEur.isNegative() ? "text-amber-800" : "text-emerald-800"}`}>
      {gapText(saving.savingEur.abs(), pct)} {saving.savingEur.isNegative() ? "above" : "below"} {BASE_NETWORK} ({againstLabel})
    </div>
  );
}

/** Best-mix country cell: the gap to the next-cheapest offer, or "Effectively equal" below the tolerance. */
export function RunnerUpNote({
  winnerTotal,
  runnerUp,
  tolerancePct,
}: {
  winnerTotal: Decimal;
  runnerUp: { agencyName: string; totalEur: Decimal };
  tolerancePct: Decimal;
}) {
  const gap = compareBestToNext(
    [
      { id: "winner", total: winnerTotal },
      { id: "next", total: runnerUp.totalEur },
    ],
    tolerancePct,
  );
  if (!gap || gap.kind === "only") return null;
  if (gap.kind === "near_tie") {
    return (
      <span className="block font-medium text-slate-800">
        {effectivelyEqualText(gap.diffPct, BASE_COUNTRY)} with {runnerUp.agencyName}
      </span>
    );
  }
  return (
    <span className="block">
      next: {runnerUp.agencyName}, {gapText(gap.diffEur, gap.diffPct)} above {BASE_COUNTRY}
    </span>
  );
}

/**
 * Score near-ties: on an option ranked by score. Within the tolerance of the best it says "Effectively equal
 * on score" with the difference to the best (the best: to the next) and never names a winner.
 */
export function ScoreBadge({
  id,
  comparison,
  scoreOf,
  labelOf,
}: {
  id: string;
  comparison: ScoreComparison | null;
  scoreOf: (id: string) => Decimal | undefined;
  labelOf: (id: string) => string;
}) {
  if (!comparison || comparison.kind === "only") return null;
  const best = scoreOf(comparison.bestId);
  const mine = scoreOf(id);
  if (comparison.kind === "near_tie") {
    if (!comparison.withinTolerance.includes(id) || !best || !mine) return null;
    const diff = id === comparison.bestId ? comparison.diffPoints : best.minus(mine);
    const others = comparison.withinTolerance.filter((x) => x !== id).map(labelOf);
    return (
      <div className="mt-1 space-y-0.5">
        <div className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800">{effectivelyEqualOnScoreText(diff)}</div>
        <div className="text-xs text-slate-600">with {others.join(" and ")}</div>
      </div>
    );
  }
  if (id !== comparison.bestId) return null;
  return (
    <div className="mt-1 space-y-0.5">
      <div className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-900">Highest score</div>
      <div className="text-xs text-slate-600">
        {formatScore(comparison.diffPoints)} points above {labelOf(comparison.nextId)}
      </div>
    </div>
  );
}