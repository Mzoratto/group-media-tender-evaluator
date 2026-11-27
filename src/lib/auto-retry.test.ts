import { describe, expect, it } from "vitest";
import { AUTO_RETRY_DELAYS_S, nextStep, recordAttempt, type RetryLog } from "./auto-retry";

const t0 = 1_000_000;

describe("auto retry schedule", () => {
  it("waits, then retries automatically, with growing delays", () => {
    let log: RetryLog = { attempts: 0, lastAt: null };
    const steps = [];
    for (let i = 0; i < AUTO_RETRY_DELAYS_S.length; i++) {
      const step = nextStep(log, t0 + i * 10_000);
      steps.push(step);
      log = recordAttempt(log, t0 + i * 10_000);
    }
    expect(steps).toEqual(AUTO_RETRY_DELAYS_S.map((delayS, i) => ({ kind: "wait", delayS, attempt: i + 1, of: AUTO_RETRY_DELAYS_S.length })));
  });

  it("hands over to a Try again button once the automatic attempts are used up", () => {
    const log: RetryLog = { attempts: AUTO_RETRY_DELAYS_S.length, lastAt: t0 };
    expect(nextStep(log, t0 + 5_000)).toEqual({ kind: "manual" });
  });

  it("starts a fresh round when the last attempt is more than a minute old", () => {
    const log: RetryLog = { attempts: AUTO_RETRY_DELAYS_S.length, lastAt: t0 };
    expect(nextStep(log, t0 + 61_000)).toMatchObject({ kind: "wait", attempt: 1 });
  });
});
