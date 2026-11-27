import Link from "next/link";
import { SCENARIOS, type ResolvedScenario } from "@/lib/tender-costs";

/** Low / expected / high, as links (`?scenario=`), shared by the costs and scenarios pages. */
export function ScenarioSwitch({ basePath, resolved }: { basePath: string; resolved: ResolvedScenario }) {
  return (
    <nav aria-label="Scenario" className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-sm">
      {SCENARIOS.map((s) => (
        <Link
          key={s}
          href={`${basePath}?scenario=${s}`}
          aria-current={s === resolved.scenario ? "page" : undefined}
          className={`rounded px-3 py-1 ${s === resolved.scenario ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}
        >
          {resolved.labels[s]}
        </Link>
      ))}
    </nav>
  );
}
