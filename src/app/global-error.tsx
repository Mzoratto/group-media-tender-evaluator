"use client";

import "./globals.css";

/** Last resort when the root layout itself fails. Database outages are handled lower down (error.tsx, header). */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="bg-page p-6 text-ink">
        <p className="pill pill-warn mb-4">
          Demo with fictional data
        </p>
        <div role="alert" className="card max-w-xl p-6">
          <p className="font-extrabold text-ink">The app could not be displayed.</p>
          <p className="mt-1 text-sm text-muted">Try again in a few seconds.</p>
          <button
            type="button"
            onClick={() => retry()}
            className="btn btn-primary mt-4"
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
