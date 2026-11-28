"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { withCountry } from "@/lib/country-view";
import { LinkPending } from "./link-pending";

export function TenderNav({ tenderId }: { tenderId: string }) {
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
            <LinkPending />
          </Link>
        );
      })}
    </nav>
  );
}
