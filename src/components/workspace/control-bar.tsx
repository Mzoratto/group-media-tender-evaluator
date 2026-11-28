import Link from "next/link";
import { withCountry } from "@/lib/country-view";
import { SCENARIOS, type Scenario } from "@/lib/tender-costs";
import type { CostView, Workspace, WorkspaceTab } from "./model";

type State = { tab: WorkspaceTab; cost: CostView; scenario: Scenario };

/** The workspace URL for a state; defaults are left out so the plain tender URL is the default view. */
export function workspaceHref(ws: Pick<Workspace, "tenderId" | "countryParam">, s: State): string {
  const params = new URLSearchParams();
  if (s.tab !== "matrix") params.set("view", s.tab);
  if (s.cost !== "normalised") params.set("cost", s.cost);
  if (s.scenario !== "expected") params.set("scenario", s.scenario);
  const query = params.toString();
  return withCountry(`/tenders/${ws.tenderId}${query ? `?${query}` : ""}`, ws.countryParam);
}

function Segmented<T extends string>({ label, options, current, href }: { label: string; options: [T, string][]; current: T; href: (v: T) => string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2">
      {/* The nav's label names the group for screen readers; the visible copy shows where there is room. */}
      <span aria-hidden className="label-caps hidden text-muted min-[1440px]:inline">
        {label}
      </span>
      <span className="inline-flex flex-wrap gap-0.5 rounded-control border border-line bg-subtle p-1">
        {options.map(([value, text]) => (
          <Link
            key={value}
            href={href(value)}
            aria-current={value === current ? "true" : undefined}
            className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${value === current ? "bg-carbon text-accent" : "text-muted hover:text-ink"}`}
          >
            {text}
          </Link>
        ))}
      </span>
    </nav>
  );
}

/**
 * Matrix or clarifications, the cost shown in every column, and the scenario (all as links: the state is in the URL).
 * `clarifications`: entries still waiting for an answer or a bidder's reply.
 */
export function ControlBar({ ws, clarifications }: { ws: Workspace; clarifications: number }) {
  const state: State = { tab: ws.tab, cost: ws.cost, scenario: ws.scenario.scenario };
  const href = (patch: Partial<State>) => workspaceHref(ws, { ...state, ...patch });
  return (
    <section aria-label="Workspace controls" className="card flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-2.5">
      <Segmented
        label="Show"
        options={[
          ["matrix", "Matrix"],
          ["clarifications", `Clarifications log (${clarifications} open)`],
        ]}
        current={ws.tab}
        href={(tab) => href({ tab })}
      />
      <Segmented
        label="Cost"
        options={[
          ["normalised", "Normalised annual cost"],
          ["raw", "Raw quote"],
        ]}
        current={ws.cost}
        href={(cost) => href({ cost })}
      />
      <Segmented label="Scenario" options={SCENARIOS.map((s): [Scenario, string] => [s, ws.scenario.labels[s]])} current={ws.scenario.scenario} href={(scenario) => href({ scenario })} />
    </section>
  );
}
