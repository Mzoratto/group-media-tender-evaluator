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
    <div role="alert" className="card p-6">
      <p className="font-extrabold text-ink">This page could not be loaded.</p>
      <p className="mt-1 text-sm text-muted">The demo database may be waking up after being idle.</p>
      <p role="status" aria-live="polite" className="mt-3 flex items-center gap-2 text-sm text-ink">
        {(retrying || step.kind === "wait") && (
          <span aria-hidden className="inline-block size-4 animate-spin rounded-full border-2 border-ink border-t-transparent motion-reduce:animate-none" />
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
        className="btn btn-primary mt-4"
      >
        {step.kind === "wait" ? "Try now" : "Try again"}
      </button>
    </div>
  );
}
