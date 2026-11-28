import type Decimal from "decimal.js";
import { CHANNELS, latestYearSample, median, type Channel } from "@/domain/calc";
import { countryCurrency } from "@/domain/countries";

// Reference CPM snapshot (D3): per country and channel, the median of the latest year of CPM records in the
// country's currency dated before the tender was created. Taken once; records added later never change it. Fewer
// than MIN_REFERENCE_SAMPLE records: no reference CPM ("insufficient benchmark: enter a reference CPM", slice 08),
// and the country stays incomplete on the cost page until the buyer enters one.

export const MIN_REFERENCE_SAMPLE = 3;

export type CpmRecord = { countryCode: string | null; channel: string | null; currency: string | null; year: number; value: Decimal; recordedOn: string };
export type ReferenceCpm = { countryCode: string; channel: Channel; cpmLocal: string | null; sourceYear: number | null; sampleSize: number };

/** `before`: the tender's creation day (YYYY-MM-DD); only records dated earlier count. */
export function referenceCpmSnapshot(records: readonly CpmRecord[], countryCodes: readonly string[], before: string): ReferenceCpm[] {
  return countryCodes.flatMap((countryCode) => {
    const currency = countryCurrency(countryCode);
    return CHANNELS.map((channel): ReferenceCpm => {
      const sample = latestYearSample(
        records
          .filter((r) => r.countryCode === countryCode && r.channel === channel && r.currency === currency && r.recordedOn < before)
          .map((r) => ({ year: r.year, value: r.value })),
      );
      const n = sample?.values.length ?? 0;
      if (!sample || n < MIN_REFERENCE_SAMPLE) return { countryCode, channel, cpmLocal: null, sourceYear: null, sampleSize: n };
      return { countryCode, channel, cpmLocal: median(sample.values).toFixed(4), sourceYear: sample.year, sampleSize: n };
    });
  });
}

/** The pairs without a reference CPM, for the buyer to fill in. */
export const insufficientPairs = (snapshot: readonly ReferenceCpm[]): { country: string; channel: Channel; n: number }[] =>
  snapshot.filter((r) => r.cpmLocal === null).map((r) => ({ country: r.countryCode, channel: r.channel, n: r.sampleSize }));
