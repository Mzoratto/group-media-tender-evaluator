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

## As built (D37)

- **Feed:** `syncOfferFieldsToBenchmark(tx, fieldIds)` in `src/db/benchmark-feed.ts` (batched; the plan's single-field `syncOfferFieldToBenchmark`) runs in the confirm and correct transactions and in the seed after offer fields are restored, so seeded confirmed prices are in the database from the start (350 records after seeding). It deletes the field's records and writes what the field now gives: nothing for pending, "not stated" or sample-tender fields.
- **What a field gives** (`pointsFromField`, `src/domain/benchmark.ts`): CPM per country and channel; commission as the first-tier rate (a tiered offer has no single rate); fixed fee, and monthly retainer × 12, as `fee_annual`; one `day_rate` per rate-card role. A network's rate card is group-wide (`country_code` null, now nullable); a local agency's belongs to its one country.
- **Schema (migration 0011):** lookup index `(metric, country_code, channel, role, year)`; unique `(source_offer_field_id, coalesce(role, ''))` where the source is set, because a rate card gives one record per role (the plan had unique per field); `source_offer_field_id` references `offer_fields` with cascade.
- **Comparison:** `compareToMedian` in `src/domain/calc/benchmark.ts`; `compareWithGroup` picks like-for-like records (D37), keeps the latest year (D18) and leaves out every record of the offer being compared, not only the field's own: Ombrevale quotes the same commission in seven countries and would otherwise pull its own median. Seeded examples: "10.0% below the group median CPM for online video in Poland (n = 5, 2026)" (Wrzosmark), "Group median day rate for Programmatic specialist (EUR): insufficient data (n = 2)" (Ombrevale).
- **Queries:** `getBenchmarkRecords` (cached per request) reads the whole table once, leaving out records whose source field belongs to a sample tender; `listBenchmarks(filters)` and `getBenchmarkBadges(offers)` work in memory on it (the plan's `getComparisonSample` per field would have been one query per badge).
- **Reference CPM snapshot (D3):** computed by the seed from seed CPM records only and stored per tender; nothing recomputes it, so fed records never change it (integration test).
- **UI:** `/benchmarks` (header link "Benchmarks"), GET filters for metric, country, channel or role, year, kind; value and currency columns; source links to the offer for fed records. Badges on the offer comparison matrix and the offer detail field panel: above amber, below green, at neutral, insufficient grey.
- Seed adds commission levels, annual fees and day rates for two years, and two Programmatic specialist (EUR, ME) points.
