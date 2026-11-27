import { describe, expect, it } from "vitest";
import { dec, sum } from "@/domain/calc";
import { countryCurrency } from "@/domain/countries";
import { seedClock } from "../ids";
import { seedBenchmarkRecords, SEED_REFERENCE_CPMS } from "./benchmarks";
import { SEED_COUNTRY_PLANS } from "./tender";

describe("seed data sanity", () => {
  it("every country's channel split sums to 100", () => {
    for (const plan of SEED_COUNTRY_PLANS) {
      expect(sum(Object.values(plan.split).map(dec)).toString(), plan.code).toBe("100");
    }
  });

  it("each country uses its own currency", () => {
    for (const plan of SEED_COUNTRY_PLANS) expect(plan.currency).toBe(countryCurrency(plan.code));
  });

  it("the latest-year benchmark median equals the designed reference CPM", () => {
    const clock = seedClock(new Date("2026-11-26T12:00:00Z"));
    const latest = seedBenchmarkRecords(clock).filter((r) => r.year === 2026 && r.countryCode === "PL" && r.channel === "online_video");
    expect(latest.map((r) => r.value).sort()).toEqual(["31.86", "33.54", "35.22"]);
    expect(SEED_REFERENCE_CPMS.PL.online_video).toBe("33.54");
  });
});
