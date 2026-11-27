"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { nextStep, recordAttempt, type RetryLog } from "@/lib/auto-retry";

// The boundary re-renders after every failed retry, so attempt counts live outside the component.
const logs = new Map<string, RetryLog>();

export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  const path = usePathname();
  const router = useRouter();
  const [retrying, startTransition] = useTransition();
  const [step] = useState(() => nextStep(logs.get(path) ?? { attempts: 0, lastAt: null }, Date.now()));
  const [secondsLeft, setSecondsLeft] = useState(step.kind === "wait" ? step.delayS : 0);

  const attempt = (): void => {
    logs.set(path, recordAttempt(logs.get(path) ?? { attempts: 0, lastAt: null }, Date.now()));
    // Refresh the whole route (header included) and re-render this boundary's children.
    startTransition(() => {
      router.refresh();
      retry();
    });
  };

  useEffect(() => {
    if (step.kind !== "wait") return;
    if (secondsLeft <= 0) {
      attempt();
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
    // attempt only reads stable values; re-running on its identity would restart the countdown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, step.kind]);

  const manualRetry = (): void => {
    logs.delete(path);
    attempt();
  };

  return (
    <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-6">
      <p className="font-medium text-amber-950">This page could not be loaded.</p>
      <p className="mt-1 text-sm text-amber-900">The demo database may be waking up after being idle.</p>
      <p role="status" aria-live="polite" className="mt-3 flex items-center gap-2 text-sm text-amber-950">
        {(retrying || step.kind === "wait") && (
          <span aria-hidden className="inline-block size-4 animate-spin rounded-full border-2 border-amber-700 border-t-transparent motion-reduce:animate-none" />
        )}
        {retrying
          ? "Trying again…"
          : step.kind === "wait"
            ? `Trying again automatically in ${secondsLeft} s (attempt ${step.attempt} of ${step.of}).`
            : "Still not reachable after several attempts."}
      </p>
      <button
        type="button"
        onClick={manualRetry}
        disabled={retrying}
        className="mt-4 rounded-md bg-amber-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900 disabled:opacity-60"
      >
        {step.kind === "wait" ? "Try now" : "Try again"}
      </button>
    </div>
  );
}
