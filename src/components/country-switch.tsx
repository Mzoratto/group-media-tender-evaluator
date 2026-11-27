"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { countryName } from "@/domain/countries";
import { resolveCountryView, withCountry } from "@/lib/country-view";
import { LinkPending } from "./link-pending";

/**
 * The tender's country switch (D40): "All countries" plus one button per country in scope; codes on small
 * screens, names from `sm` up. Exactly one is active. The choice goes into `?country=`, other parameters stay.
 */
export function CountrySwitch({ countries, homeCountry }: { countries: string[]; homeCountry: string | null }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view = resolveCountryView(searchParams.get("country") ?? undefined, homeCountry, countries);
  const href = (param: string) => withCountry(`${pathname}${searchParams.size > 0 ? `?${searchParams.toString()}` : ""}`, param);
  const options = [{ param: "all", short: "All", long: "All countries", active: view.country === null }].concat(
    countries.map((c) => ({ param: c, short: c, long: countryName(c), active: view.country === c })),
  );
  return (
    <nav aria-label="Country view" className="flex flex-wrap gap-1.5 print:hidden">
      {options.map((o) => (
        <Link
          key={o.param}
          href={href(o.param)}
          aria-current={o.active ? "true" : undefined}
          aria-label={o.long}
          className={`rounded-control px-3 py-1.5 text-xs font-bold ${
            o.active ? "bg-carbon text-on-carbon" : "border border-input-line bg-card text-ink hover:bg-subtle"
          }`}
        >
          <span className="sm:hidden">{o.short}</span>
          <span className="hidden sm:inline">{o.long}</span>
          <LinkPending />
        </Link>
      ))}
    </nav>
  );
}
