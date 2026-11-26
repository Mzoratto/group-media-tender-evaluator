import { CHANNELS, dec, type Channel } from "@/domain/calc";
import { countryCurrency, type CountryCode } from "@/domain/countries";
import { seedUuid, type SeedClock } from "../ids";

/**
 * Fictional latest-year CPMs (local currency) per country and channel. The seeded latest-year
 * records are designed so their median is exactly this value; it becomes the tender's reference CPM.
 */
export const SEED_REFERENCE_CPMS: Record<CountryCode, Record<Channel, string>> = {
  CZ: { tv: "100.00", online_video: "200.00", display: "50.00", paid_social: "75.00", ooh: "62.50" },
  SK: { tv: "3.60", online_video: "7.50", display: "1.80", paid_social: "2.80", ooh: "2.20" },
  PL: { tv: "16.34", online_video: "33.54", display: "8.17", paid_social: "12.47", ooh: "10.32" },
  RO: { tv: "13.00", online_video: "30.00", display: "7.00", paid_social: "11.00", ooh: "9.00" },
  HR: { tv: "3.40", online_video: "7.00", display: "1.70", paid_social: "2.70", ooh: "2.10" },
  ME: { tv: "2.20", online_video: "5.00", display: "1.20", paid_social: "2.00", ooh: "1.50" },
  LT: { tv: "3.20", online_video: "7.20", display: "1.70", paid_social: "2.60", ooh: "2.00" },
};

export type SeedBenchmarkRecord = {
  id: string;
  metric: "cpm";
  countryCode: CountryCode;
  channel: Channel;
  year: number;
  value: string;
  currency: string;
  kind: "quoted" | "contracted";
  sourceLabel: string;
  recordedOn: string;
};

// Three records per year: latest year at 95% / 100% / 105% of the reference, previous year at 92% / 96% / 100%.
const LATEST = [
  { factor: "0.95", kind: "quoted", daysAgo: 40 },
  { factor: "1.00", kind: "contracted", daysAgo: 75 },
  { factor: "1.05", kind: "quoted", daysAgo: 110 },
] as const;
const PREVIOUS = [
  { factor: "0.92", kind: "contracted", daysAgo: 400 },
  { factor: "0.96", kind: "quoted", daysAgo: 435 },
  { factor: "1.00", kind: "contracted", daysAgo: 470 },
] as const;

export function seedBenchmarkRecords(clock: SeedClock): SeedBenchmarkRecord[] {
  const out: SeedBenchmarkRecord[] = [];
  for (const [country, byChannel] of Object.entries(SEED_REFERENCE_CPMS) as [CountryCode, Record<Channel, string>][]) {
    for (const channel of CHANNELS) {
      const ref = dec(byChannel[channel]);
      for (const [year, rows] of [
        [clock.year, LATEST],
        [clock.year - 1, PREVIOUS],
      ] as const) {
        rows.forEach((row, i) => {
          out.push({
            id: seedUuid(`benchmark:cpm:${country}:${channel}:${year === clock.year ? "latest" : "previous"}:${i}`),
            metric: "cpm",
            countryCode: country,
            channel,
            year,
            value: ref.times(row.factor).toFixed(2),
            currency: countryCurrency(country),
            kind: row.kind,
            sourceLabel: `Seed: fictional ${row.kind} CPM`,
            recordedOn: clock.daysAgo(row.daysAgo),
          });
        });
      }
    }
  }
  return out;
}
