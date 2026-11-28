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

## As built (PR #19)

**Owner's answers (D60).** Add and edit on their own pages; "All" grouped under window headings; the seed's passed deadline on a contract that renews automatically, stated as "Notice deadline passed 21 days ago · renews automatically on <date> for <term>". Editing is for the procurement role (the preselected answer; the question itself was not answered).

**Differences from the plan above:**

1. **Seed split 1 / 3 / 2 / 4** (passed, within 90, 91–180, later) instead of 0 / 3 / 2 / 5, at the owner's request. Supplier names were checked by web search; ten candidates were dropped because companies use them (listed in `seed/data/contracts.ts`).
2. **Renewal term stored** (`renewal_term_months`, 1–60, set exactly when the contract renews automatically) so the row can say what a missed deadline commits the group to. "Renews on" is the day after the end date.
3. **No `seed_key` column**: seeded rows use fixed ids (`seedUuid("contract:<key>")`), as every other seeded table does (D20).
4. **Currency follows the country** and is not entered; the rate and its date are asked only for CZK, PLN and RON.
5. **Seed dates count from the Prague calendar date**, the one the page counts from, so "21 days ago" holds at any hour (the rest of the seed uses the UTC date).
6. **Date maths in `src/domain/calc/dates.ts`** also has `addDays`, `addMonths` (clamped to the month's last day) and `formatCalendarDate`; the timeline and its sentence are in `src/domain/contracts.ts`.
7. **Two migrations**: 0018 creates `contracts`; 0019 fixes its renewal check, which let `auto_renewal = true` with no term through (a null makes the CHECK pass). The integration test that found it stays. Both are applied to `dev` and `test` only.
8. **Shared form fields**: the field helpers moved from the tender form to `src/components/form-fields.tsx`, used by both forms; no behaviour change.
9. **The demo reset** includes `contracts` (`seed/demo-tables.ts`); the README's module table has the tracker's row.
