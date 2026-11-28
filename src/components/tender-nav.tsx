"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { withCountry } from "@/lib/country-view";
import { LinkPending } from "./link-pending";

/** `negotiationOpen`: rounds awaiting a reply plus revised figures awaiting confirmation (slice 12), shown on the tab. */
export function TenderNav({ tenderId, negotiationOpen = 0 }: { tenderId: string; negotiationOpen?: number }) {
  const pathname = usePathname();
  // The country view (D40) stays active across tabs; other page parameters do not.
  const country = useSearchParams().get("country");
  const base = `/tenders/${tenderId}`;
  const items = [
    { href: base, label: "Workspace" },
    { href: `${base}/offers`, label: "Offers" },
    { href: `${base}/costs`, label: "Costs" },
    { href: `${base}/scenarios`, label: "Scenarios" },
    { href: `${base}/scoring`, label: "Scoring" },
    { href: `${base}/compliance`, label: "Compliance" },
    { href: `${base}/negotiation`, label: "Negotiation" },
    { href: `${base}/auction`, label: "Auction" },
    { href: `${base}/memo`, label: "Memo" },
    { href: `${base}/brief`, label: "Brief" },
    { href: `${base}/setup`, label: "Setup" },
  ];
  return (
    <nav aria-label="Tender" className="flex flex-wrap gap-1 sm:flex-nowrap sm:overflow-x-auto print:hidden">
      {items.map((item) => {
        const active = item.href === base ? pathname === base : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={withCountry(item.href, country)}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 whitespace-nowrap rounded-control px-3 py-2 text-xs font-bold ${
              active ? "bg-carbon text-on-carbon" : "text-muted hover:bg-subtle hover:text-ink"
            }`}
          >
            {item.label}
            {item.href === `${base}/negotiation` && negotiationOpen > 0 && (
              <span className={`ml-1.5 rounded-full px-1.5 text-label font-extrabold tabular-nums ${active ? "bg-on-carbon text-carbon" : "bg-warn-bg text-warn-fg"}`}>
                {negotiationOpen}
                <span className="sr-only"> awaiting a reply or a confirmation</span>
              </span>
            )}
            <LinkPending />
          </Link>
        );
      })}
    </nav>
  );
}
