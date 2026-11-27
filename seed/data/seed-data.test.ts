import { describe, expect, it } from "vitest";
import { dec, sum } from "@/domain/calc";
import { countryCurrency } from "@/domain/countries";
import { criteriaFixedStatus } from "@/domain/criteria-status";
import { seedClock } from "../ids";
import { seedBenchmarkRecords, SEED_REFERENCE_CPMS } from "./benchmarks";
import { SEED_AGENCIES } from "./offers";
import { SAMPLE_AGENCY, SAMPLE_CRITERIA_FIXED_DAYS_AGO } from "./sample-tender";
import { MAIN_CRITERIA_FIXED_DAYS_AGO, SEED_COUNTRY_PLANS, tenderReference } from "./tender";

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

  it("tender references follow the stored DEMO-<year>-<nn> format (D49)", () => {
    expect(tenderReference(2027, 1)).toBe("DEMO-2027-01");
    expect(tenderReference(2027, 0)).toBe("DEMO-2027-00");
    expect(tenderReference(2027, 12)).toMatch(/^DEMO-[0-9]{4}-[0-9]{2}$/);
  });

  it("main criteria were fixed before its offers; the sample's changed after (D50 planted case)", () => {
    const clock = seedClock(new Date("2026-11-26T12:00:00Z"));
    const main = criteriaFixedStatus(
      [clock.daysAgo(MAIN_CRITERIA_FIXED_DAYS_AGO)],
      SEED_AGENCIES.map((a) => clock.daysAgo(a.receivedDaysAgo)),
    );
    expect(main?.kind).toBe("before_offers");
    const sample = criteriaFixedStatus([clock.daysAgo(SAMPLE_CRITERIA_FIXED_DAYS_AGO)], [clock.daysAgo(SAMPLE_AGENCY.receivedDaysAgo)]);
    expect(sample?.kind).toBe("changed_after_offers");
  });
});
