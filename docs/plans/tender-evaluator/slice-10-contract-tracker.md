# Slice 10: Contract tracker

## Scope and user flow

`/contracts` lists signed contracts: supplier, country, category, annual value (local currency and EUR), start date, end date, notice period (days), and the action date = notice deadline = end date − notice period. Three views: "Notice deadline passed", "Within 90 days", "91–180 days", plus "All". Rows sorted by notice deadline. The buyer can add, edit and archive contracts (audited).

Seed: ten fictional contracts across countries and categories, dates relative to the seed day; three with a notice deadline within 90 days, two within 91–180 days, the rest later (none passed, so the "passed" view shows its empty state).

## Dependencies

Slice 02 (audit, current user, FX conventions).

## Files

Create:
- `src/domain/calc/dates.ts`: notice deadline and bucket maths; `src/domain/calc/dates.test.ts`.
- `src/db/schema/contracts.ts`: `contracts`.
- `src/db/queries/contracts.ts`, `src/app/contracts/page.tsx`, `src/app/contracts/actions.ts` (`createContract`, `updateContract`, `archiveContract`).
- `seed/data/contracts.ts`.

## Schema

```
contracts(id uuid pk, supplier text, country_code text, category text, annual_value numeric(18,2), currency text,
          fx_rate_per_eur numeric(18,6), fx_date date, start_date date, end_date date, notice_days int,
          auto_renewal bool, archived bool default false, seed_key text unique null, created_by uuid, updated_at)
```

EUR value uses the FX rate stored with the contract (entered by the buyer), shown with formula.

## Function signatures

```ts
noticeDeadline(endDate: string /* ISO date */, noticeDays: number): string;
deadlineBucket(deadline: string, today: string): "passed" | "within_90" | "within_180" | "later";   // within_90: 0..90 days; within_180: 91..180
```

## Validation rules

- End date after start date; notice days 0–365; annual value > 0; currency matches country (EUR countries EUR); FX > 0 (EUR = 1).
- Dates are calendar dates in `Europe/Prague`; "today" comes from the server in that zone; tests pass `today` explicitly.

## UI states

- Tabs with counts; empty state per tab ("No contracts with a notice deadline in this window"); archived toggle; form errors inline.

## Tests

Unit: deadline arithmetic across month ends and leap day; bucket boundaries at 0, 90, 91, 180, 181 days and negative.
Integration: seed gives 3 / 2 / 5 split; editing end date moves a contract between buckets and writes audit.
E2E: `/contracts` "Within 90 days" shows three contracts with action dates.

## Verification

```sh
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npm run dev   # walk: Contracts tabs → add contract → edit → archive → /audit
```

## Definition of done

- Buckets correct relative to today; seeded counts as specified.
- Tracker row 10 ticked; PR opened.
