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
    { href: base, label: "Overview" },
    { href: `${base}/offers`, label: "Offers" },
    { href: `${base}/costs`, label: "Costs" },
    { href: `${base}/scenarios`, label: "Scenarios" },
    { href: `${base}/scoring`, label: "Scoring" },
    { href: `${base}/compliance`, label: "Compliance" },
    { href: `${base}/memo`, label: "Memo" },
  ];
  return (
    <nav aria-label="Tender" className="flex gap-1 overflow-x-auto border-b border-slate-200 print:hidden">
      {items.map((item) => {
        const active = item.href === base ? pathname === base : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={withCountry(item.href, country)}
            aria-current={active ? "page" : undefined}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${
              active ? "border-slate-900 text-slate-900" : "border-transparent text-slate-600 hover:text-slate-900"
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
