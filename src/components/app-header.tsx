import Link from "next/link";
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

export function AppHeader() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/tenders" className="text-sm font-semibold tracking-tight text-slate-900">
          Group Media &amp; Marketing Tender Evaluator
        </Link>
        <nav aria-label="Main" className="flex items-center gap-4 text-sm text-slate-600">
          <Link href="/tenders" className="hover:text-slate-900">
            Tenders
          </Link>
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <DemoLabel />
          <ModeBadge />
        </div>
      </div>
    </header>
  );
}

export function AppFooter() {
  const { mode, missing } = getLlmMode();
  return (
    <footer className="mt-auto border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl space-y-1 px-4 py-4 text-xs text-slate-500 sm:px-6">
        <p>Independent portfolio demo. Every company, agency, person and figure in it is fictional.</p>
        <p>
          {mode === "live"
            ? "Mode: live. Offer text is sent only to the configured LLM API."
            : `Mode: offline, running on saved extractions. Live mode needs ${missing.join(", ")}.`}
        </p>
      </div>
    </footer>
  );
}
