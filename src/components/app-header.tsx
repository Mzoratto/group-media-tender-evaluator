import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { RoleSwitcher } from "@/components/role-switcher";
import { listUsers, type AppUser } from "@/db/queries/users";
import { getCurrentUser } from "@/lib/current-user";
import { getLlmMode } from "@/lib/mode";

export function DemoLabel() {
  return (
    <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
      Demo with fictional data
    </span>
  );
}

function ModeBadge() {
  const { mode, missing } = getLlmMode();
  const live = mode === "live";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        live ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-slate-300 bg-slate-50 text-slate-700"
      }`}
      title={live ? "Live LLM calls enabled" : `Live mode needs: ${missing.join(", ")}`}
    >
      <span aria-hidden className={`size-1.5 rounded-full ${live ? "bg-emerald-500" : "bg-slate-400"}`} />
      {live ? "Live mode" : "Offline mode: saved extractions"}
    </span>
  );
}

/**
 * The only part of the header that needs the database. It streams in (so pages can show their loading
 * state while a cold database wakes) and degrades to a note instead of taking the whole page down.
 */
async function ActingAs() {
  let data: { current: AppUser; users: AppUser[] } | null = null;
  try {
    const [current, users] = await Promise.all([getCurrentUser(), listUsers()]);
    data = { current, users };
  } catch (error) {
    // Next signals dynamic rendering by throwing; those must pass through untouched.
    unstable_rethrow(error);
    console.error("role switcher: could not load users", error);
  }
  if (!data) {
    return (
      <span role="status" className="text-xs text-amber-800">
        Users unavailable: the database cannot be reached.
      </span>
    );
  }
  return (
    <>
      <RoleSwitcher key={data.current.id} users={data.users} currentId={data.current.id} />
      <Link href="/account" className="text-xs text-slate-600 underline hover:text-slate-900">
        Home country: {data.current.homeCountry ?? "none"}
      </Link>
    </>
  );
}

export function AppHeader() {
  return (
    <header className="border-b border-slate-200 bg-white print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/tenders" className="text-sm font-semibold tracking-tight text-slate-900">
          Group Media &amp; Marketing Tender Evaluator
        </Link>
        <nav aria-label="Main" className="flex items-center gap-4 text-sm text-slate-600">
          <Link href="/tenders" className="hover:text-slate-900">
            Tenders
          </Link>
          <Link href="/benchmarks" className="hover:text-slate-900">
            Benchmarks
          </Link>
          <Link href="/compliance/checklists" className="hover:text-slate-900">
            Checklists
          </Link>
          <Link href="/audit" className="hover:text-slate-900">
            Audit log
          </Link>
        </nav>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
          <DemoLabel />
          <ModeBadge />
          <Suspense fallback={<span className="h-6 w-56 animate-pulse rounded-md bg-slate-100" aria-hidden />}>
            <ActingAs />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

export function AppFooter() {
  const { mode, missing } = getLlmMode();
  return (
    <footer className="mt-auto border-t border-slate-200 bg-white print:hidden">
      <div className="mx-auto max-w-7xl space-y-1 px-4 py-4 text-xs text-slate-500 sm:px-6">
        <p>Independent portfolio demo. Every company, agency, person and figure in it is fictional.</p>
        <p>
          Role switcher for the demo. Not access control: anyone can act as any user, and the audit log records the name
          chosen.
        </p>
        <p>
          {mode === "live"
            ? "Mode: live. Offer text is sent only to the configured LLM API."
            : `Mode: offline, running on saved extractions. Live mode needs ${missing.join(", ")}.`}
        </p>
      </div>
    </footer>
  );
}
