import Link from "next/link";
import { withCountry } from "@/lib/country-view";
import { SCENARIOS, type ResolvedScenario } from "@/lib/tender-costs";

/** Low / expected / high, as links (`?scenario=`), shared by the costs and scenarios pages; keeps the country view. */
export function ScenarioSwitch({ basePath, resolved, countryParam }: { basePath: string; resolved: ResolvedScenario; countryParam: string | null }) {
  return (
    <nav aria-label="Scenario" className="card inline-flex gap-1 p-1 text-sm font-bold">
      {SCENARIOS.map((s) => (
        <Link
          key={s}
          href={withCountry(`${basePath}?scenario=${s}`, countryParam)}
          aria-current={s === resolved.scenario ? "page" : undefined}
          className={`rounded-control px-3 py-1.5 ${s === resolved.scenario ? "bg-carbon text-on-carbon" : "text-muted hover:bg-subtle hover:text-ink"}`}
        >
          {resolved.labels[s]}
        </Link>
      ))}
    </nav>
  );
}
