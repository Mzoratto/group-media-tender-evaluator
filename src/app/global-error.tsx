"use client";

import "./globals.css";

/** Shown when the root layout itself fails (it reads the acting user from the database). */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 p-6 text-slate-900">
        <p className="mb-4 inline-flex rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
          Demo with fictional data
        </p>
        <div role="alert" className="max-w-xl rounded-lg border border-red-200 bg-red-50 p-6">
          <p className="font-medium text-red-900">The app could not reach its database.</p>
          <p className="mt-1 text-sm text-red-800">It may be waking up. Try again in a few seconds.</p>
          <button
            type="button"
            onClick={() => retry()}
            className="mt-4 rounded-md bg-red-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800"
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
