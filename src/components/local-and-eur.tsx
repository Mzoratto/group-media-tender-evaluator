import { formatMoney, type CountryCost } from "@/domain/calc";

/** One offer's cost in one country, as the country view shows it (D40): local currency, EUR beside it, and the rate. */
export function LocalAndEur({ cost }: { cost: CountryCost | undefined }) {
  if (!cost) return <span className="text-muted">Not offered in this country</span>;
  if (cost.status === "incomplete") return <span className="text-warn-fg">Incomplete</span>;
  return (
    <span className="block">
      <span className="block font-extrabold tabular-nums">{formatMoney(cost.totalLocal, cost.currency)}</span>
      <span className="block tabular-nums">{formatMoney(cost.totalEur, "EUR")}</span>
      <span className="block text-xs font-normal text-muted">{cost.eurFormula}</span>
    </span>
  );
}
