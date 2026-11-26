# Slice 07: Price-benchmarking database

## Scope and user flow

`/benchmarks` is the group price database: CPM by country, channel and year; commission and fee levels; day rates by role. Each record is marked "quoted" or "contracted" and links to its source (seed label or offer field). Filters: metric, country, channel or role, year, kind.

Confirmed or corrected offer fields feed the database automatically (CPMs per country/channel, commission rates, annual fees, rate-card day rates) as `quoted` records dated with the offer's received date. Unconfirmed fields do not. Contracted records come from the seed (and later from signed contracts if added).

New offers are shown against the group median on the offer comparison and offer detail pages, e.g. "12% above the group median CPM for online video in Poland (n = 6, 2026)". Below three data points: "insufficient data (n = 2)", no percentage.

The reference CPM snapshot (D3) is not affected by records added after the tender was created.

## Dependencies

Slice 03 (confirmed fields). Slice 01 seeded the CPM records.

## Files

Create:
- `src/domain/calc/benchmark.ts`, `src/domain/calc/benchmark.test.ts`.
- `src/db/queries/benchmarks.ts`: `listBenchmarks(filters)`, `getComparisonSample(metric, country, channelOrRole)`.
- `src/db/benchmark-feed.ts`: `syncOfferFieldToBenchmark(tx, field)` called from confirm/correct actions.
- `src/app/benchmarks/page.tsx`, `src/components/benchmark-badge.tsx`.
- `seed/data/benchmarks.ts`: extend with commission levels, annual fees and day rates for 2025 and 2026; one role (e.g. "Programmatic specialist" in ME) with only 2 points to show "insufficient data".

Modify: offer comparison and detail pages (badges), confirm/correct actions (feed), `seed/run.ts`.

## Schema

`benchmark_records` exists from slice 01. Add index `(metric, country_code, channel, role, year)` and unique `(source_offer_field_id)` where not null, so re-confirming a field updates its record instead of duplicating it.

## Function signatures

```ts
median(values: Decimal[]): Decimal;
compareToMedian(value: Decimal, sample: Decimal[], minSample = 3):
  | { status: "ok"; median: Decimal; n: number; deltaPct: Decimal; direction: "above" | "below" | "at" }
  | { status: "insufficient_data"; n: number };
latestYearSample(records: BenchmarkRecord[]): { year: number; values: Decimal[] } | null;   // D18
```

## Validation rules

- Sample tenders (D22): `syncOfferFieldToBenchmark` does nothing for offers of a tender with `is_sample = true`; `listBenchmarks`, `getComparisonSample` and the reference CPM snapshot also filter out any record whose `source_offer_field_id` belongs to a sample tender (defence in depth). Integration test: confirming a field on the sample offer creates no record, and the benchmark list and medians are unchanged.
- Comparisons only within the same metric, country and channel/role, in local currency (D18); commission % compared across the group.
- A field corrected after feeding updates its record; a field returning to pending removes it.
- The offer being compared is excluded from its own sample.

## UI states

- Table with currency in every money header; empty filter result "No records match"; record source link.
- Badge: above (amber), below (green), at, insufficient data (grey).

## Tests

Unit: median odd/even; delta % sign and rounding; n = 2 → insufficient; latest-year selection; own record excluded.
Integration: confirming a Wrzosmark CPM creates one `quoted` record; re-correcting updates it; offer comparison badge text for a seeded case matches the expected percentage and n.
E2E: `/benchmarks` filters to online video in PL and shows records with kinds; the comparison page shows a badge with n and one "insufficient data" badge.

## Verification

```sh
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npm run dev   # walk: Benchmarks filters → offer comparison badges → confirm a field → new record appears
```

## Definition of done

- Confirmed fields feed the database; badges show median comparison with n or "insufficient data".
- Tracker row 07 ticked; PR opened.
