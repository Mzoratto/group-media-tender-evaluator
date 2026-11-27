import { describe, expect, it } from "vitest";
import { criteriaFixedStatus } from "./criteria-status";

describe("criteriaFixedStatus", () => {
  it("is null when the tender has no criteria", () => {
    expect(criteriaFixedStatus([], ["2026-11-20"])).toBeNull();
  });

  it("reports no offers when none has been received", () => {
    expect(criteriaFixedStatus(["2026-11-13"], [])).toEqual({ kind: "no_offers", fixedOn: "2026-11-13" });
  });

  it("says fixed before offers only when strictly before the first offer", () => {
    expect(criteriaFixedStatus(["2026-11-13"], ["2026-11-17", "2026-11-20"])).toEqual({
      kind: "before_offers",
      fixedOn: "2026-11-13",
      firstReceivedOn: "2026-11-17",
    });
  });

  it("treats the same day as changed after offers (conservative)", () => {
    expect(criteriaFixedStatus(["2026-11-17"], ["2026-11-17"])).toEqual({
      kind: "changed_after_offers",
      fixedOn: "2026-11-17",
      firstReceivedOn: "2026-11-17",
    });
  });

  it("flags criteria changed after the first offer was received", () => {
    expect(criteriaFixedStatus(["2026-11-24"], ["2026-11-21"])).toEqual({
      kind: "changed_after_offers",
      fixedOn: "2026-11-24",
      firstReceivedOn: "2026-11-21",
    });
  });

  it("uses the latest fixed date and the earliest received date", () => {
    // Earliest fixed (11-10) is before every offer, but one criterion changed on 11-18, after the first offer (11-17).
    expect(criteriaFixedStatus(["2026-11-10", "2026-11-18", "2026-11-12"], ["2026-11-20", "2026-11-17", "2026-11-19"])).toEqual({
      kind: "changed_after_offers",
      fixedOn: "2026-11-18",
      firstReceivedOn: "2026-11-17",
    });
    expect(criteriaFixedStatus(["2026-11-10", "2026-11-12"], ["2026-11-20", "2026-11-13"])).toEqual({
      kind: "before_offers",
      fixedOn: "2026-11-12",
      firstReceivedOn: "2026-11-13",
    });
  });
});
