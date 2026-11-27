"use client";

export default function TendersError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-6">
      <p className="font-medium text-red-900">The tender data could not be loaded.</p>
      <p className="mt-1 text-sm text-red-800">The database may be waking up. Try again in a few seconds.</p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-4 rounded-md bg-red-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900"
      >
        Try again
      </button>
    </div>
  );
}
