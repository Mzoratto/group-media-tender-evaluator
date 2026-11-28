"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import type { ShellCounts } from "@/db/queries/shell";
import { LinkPending } from "../link-pending";
import { pickContractCount } from "./contract-count";

type CountKey = Exclude<keyof ShellCounts, "contractsByCountry">;

const ITEMS: { href: string; label: string; count?: CountKey; active: (path: string) => boolean }[] = [
  // Slice 11: the dashboard is the start page; reports for a chosen period.
  { href: "/", label: "Dashboard", active: (p) => p === "/" },
  { href: "/tenders", label: "Active tenders", count: "tenders", active: (p) => p.startsWith("/tenders") },
  { href: "/agencies", label: "Agencies", count: "agencies", active: (p) => p.startsWith("/agencies") },
  { href: "/contracts", label: "Contracts", count: "contracts", active: (p) => p.startsWith("/contracts") },
  { href: "/benchmarks", label: "Rate benchmarks", count: "benchmarks", active: (p) => p.startsWith("/benchmarks") },
  { href: "/audit", label: "Audit log", count: "audit", active: (p) => p.startsWith("/audit") },
  { href: "/reports", label: "Reports", active: (p) => p.startsWith("/reports") },
  { href: "/compliance/checklists", label: "Checklists", count: "checklists", active: (p) => p.startsWith("/compliance") },
];

/** The "Contracts" badge reads `?country=` on `/contracts`; it suspends alone so the rest of the nav renders. */
function ContractsCount({ counts, homeCountry }: { counts: ShellCounts; homeCountry: string | null }) {
  const pathname = usePathname();
  const country = useSearchParams().get("country");
  return pickContractCount(counts, pathname, country, homeCountry);
}

/** The sidebar's pill tabs (D48); the active one is filled with the accent. Counts arrive once the database answers. */
export function NavLinks({ counts, homeCountry = null }: { counts: ShellCounts | null; homeCountry?: string | null }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="rounded-card bg-carbon-deep p-1.5">
      <ul className="space-y-1">
        {ITEMS.map((item) => {
          const active = item.active(pathname);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center justify-between gap-2 rounded-control px-3 py-2 text-sm font-bold ${
                  active ? "bg-accent text-carbon" : "text-on-carbon hover:bg-carbon-raised"
                }`}
              >
                <span>
                  {item.label}
                  <LinkPending />
                </span>
                {counts && item.count && (
                  <span
                    className={`rounded-full px-2 text-label font-extrabold tabular-nums ${active ? "bg-carbon text-accent" : "bg-carbon-raised text-on-carbon-muted"}`}
                  >
                    {item.count === "contracts" ? (
                      <Suspense fallback={pickContractCount(counts, "", null, homeCountry)}>
                        <ContractsCount counts={counts} homeCountry={homeCountry} />
                      </Suspense>
                    ) : (
                      counts[item.count]
                    )}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
