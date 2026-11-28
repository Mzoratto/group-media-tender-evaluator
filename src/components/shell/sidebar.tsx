import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { RoleSwitcher } from "@/components/role-switcher";
import { getShellCounts, type ShellCounts } from "@/db/queries/shell";
import { listUsers, type AppUser } from "@/db/queries/users";
import { countryName } from "@/domain/countries";
import { getCurrentUser } from "@/lib/current-user";
import { getLlmMode } from "@/lib/mode";
import { NavLinks } from "./nav-links";
import { ShellFrame } from "./shell-frame";

/** "DEMO · FICTIONAL DATA" (D47): on every page, in the sidebar and in the phone top bar. */
export function DemoLabel() {
  return <span className="pill whitespace-nowrap bg-accent text-carbon">Demo · fictional data</span>;
}

function Brand() {
  return (
    <Link href="/tenders" className="relative flex items-center gap-3">
      <span aria-hidden className="grid size-9 place-items-center rounded-control bg-accent text-sm font-black text-carbon">
        TE
      </span>
      {/* Below 420 px only the monogram shows, so the top bar fits; the name stays for screen readers. */}
      <span className="sr-only text-sm leading-tight font-black tracking-wide uppercase min-[420px]:not-sr-only">
        Tender <span className="text-accent">Evaluator</span>
      </span>
    </Link>
  );
}

function ModeBadge() {
  const { mode, missing } = getLlmMode();
  return (
    <span className="pill bg-carbon-raised text-on-carbon" title={mode === "live" ? "Live LLM calls enabled" : `Live mode needs: ${missing.join(", ")}`}>
      <span aria-hidden className={`size-1.5 rounded-full ${mode === "live" ? "bg-ok-bg" : "bg-on-carbon-muted"}`} />
      {mode === "live" ? "Live mode" : "Offline: saved extractions"}
    </span>
  );
}

/** Streams in: the counts need the database, which may be waking up (D27). */
async function NavWithCounts() {
  let counts: ShellCounts | null = null;
  let homeCountry: string | null = null;
  try {
    const [shellCounts, user] = await Promise.all([getShellCounts(), getCurrentUser()]);
    counts = shellCounts;
    homeCountry = user.homeCountry;
  } catch (error) {
    unstable_rethrow(error);
    console.error("sidebar: could not load counts", error);
  }
  return <NavLinks counts={counts} homeCountry={homeCountry} />;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** The acting user; clicking opens the user menu with the existing role switcher, profile and home country. */
async function UserMenu() {
  let data: { current: AppUser; users: AppUser[] } | null = null;
  try {
    const [current, users] = await Promise.all([getCurrentUser(), listUsers()]);
    data = { current, users };
  } catch (error) {
    unstable_rethrow(error);
    console.error("sidebar: could not load users", error);
  }
  if (!data) {
    return (
      <span role="status" className="text-xs text-on-carbon-muted">
        Users unavailable: the database cannot be reached.
      </span>
    );
  }
  const { current } = data;
  return (
    <details className="group relative">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-control p-2 hover:bg-carbon-raised [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-accent text-xs font-black">
          {initials(current.name)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold">{current.name}</span>
          <span className="block truncate text-xs text-on-carbon-muted">{current.title}</span>
        </span>
        <span className="sr-only">: open the user menu</span>
      </summary>
      <div className="card mt-2 space-y-3 p-3 text-ink lg:absolute lg:bottom-full lg:left-0 lg:mb-2 lg:w-80">
        <RoleSwitcher key={current.id} users={data.users} currentId={current.id} />
        <Link href="/account" className="block text-sm font-bold underline">
          Profile and home country
          <span className="block text-xs font-normal text-muted">
            Home country: {current.homeCountry ? countryName(current.homeCountry) : "none (group role)"}
          </span>
        </Link>
      </div>
    </details>
  );
}

export function Sidebar() {
  return (
    <ShellFrame brand={<Brand />} topBarExtra={<DemoLabel />}>
      <Suspense fallback={<NavLinks counts={null} />}>
        <NavWithCounts />
      </Suspense>
      <div className="mt-auto space-y-3">
        <div className="hidden flex-wrap gap-2 lg:flex">
          <DemoLabel />
        </div>
        <ModeBadge />
        <Suspense fallback={<span className="block h-12 animate-pulse rounded-control bg-carbon-raised" aria-hidden />}>
          <UserMenu />
        </Suspense>
      </div>
    </ShellFrame>
  );
}

export function AppFooter() {
  return (
    <footer className="mt-auto px-4 py-4 text-xs text-muted print:hidden sm:px-6">
      <p>Independent portfolio demo. Every company, agency, person and figure in it is fictional.</p>
      <p>Role switcher for the demo. Not access control: anyone can act as any user, and the audit log records the name chosen.</p>
    </footer>
  );
}
