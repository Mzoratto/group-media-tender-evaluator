import { formatMoney, type CountryCost } from "@/domain/calc";

/** One offer's cost in one country, as the country view shows it (D40): local currency, EUR beside it, and the rate. */
export function LocalAndEur({ cost }: { cost: CountryCost | undefined }) {
  if (!cost) return <span className="text-slate-500">Not offered in this country</span>;
  if (cost.status === "incomplete") return <span className="text-amber-800">Incomplete</span>;
  return (
    <span className="block">
      <span className="block font-semibold tabular-nums">{formatMoney(cost.totalLocal, cost.currency)}</span>
      <span className="block tabular-nums">{formatMoney(cost.totalEur, "EUR")}</span>
      <span className="block text-xs font-normal text-slate-500">{cost.eurFormula}</span>
    </span>
  );
}
