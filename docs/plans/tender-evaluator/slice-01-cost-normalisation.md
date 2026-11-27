# Slice 01: Seeded tender and cost normalisation

## Scope and user flow

Demo steps 1 and 3. A visitor opens `/`, is sent to `/tenders`, opens the seeded tender and sees four offers side by side (agency, scope, pricing model, countries covered, expected group total in EUR or "incomplete"). On `/tenders/[id]/costs` they see per-country and group totals in EUR with the formula and exchange rate beside every converted number, and switch low / expected / high.

In scope:
- App shell: header with app name, "Demo with fictional data" label, mode badge (Offline / Live, naming missing variables), nav.
- Schema, migration tooling, idempotent seed for: users (no UI yet), tender, countries, channel splits, FX table, reference CPM snapshot, benchmark CPM records (2025, 2026), agencies, offers, offer fields (cost-relevant values only, review status).
- `src/domain/calc` with cost, currency and scenario-factor maths and full unit tests.
- Test infrastructure: vitest (unit + integration against `test` branch with guard), Playwright with the first demo-path steps.
- Read-only display of FX table, reference CPMs and scenario percentages (editing arrives in slice 02 with the audit log).

Out of scope: source quotes, documents, flags, scores, editing.

## Dependencies

Scaffold commit on `main` (Next.js 16, Drizzle, node-postgres, `@neon/env`).

## Prerequisites to do first

- `TEST_DATABASE_URL_UNPOOLED` is already in `.env.local` and `.env.example` (plan PR).
- Agency names were checked by web search in the plan PR (plan README, "Seed design"); use them as listed.
- `npm i decimal.js zod` and `npm i -D drizzle-kit tsx vitest @playwright/test`; `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium` (D15).

## Files

Create:
- `drizzle.config.ts`: schema `src/db/schema/index.ts`, out `drizzle/`, `dbCredentials.url` = `DATABASE_URL_UNPOOLED` (or `TEST_DATABASE_URL_UNPOOLED` when `DB_TARGET=test`).
- `src/db/schema/index.ts`, `src/db/schema/core.ts` (users, tenders, tender_countries, tender_channel_splits, tender_fx_rates, tender_reference_cpms, benchmark_records, agencies, offers, offer_fields).
- `src/db/queries/tenders.ts`: `listTenders()`, `getTenderHeader(id)` (request-cached), `getCostInputs(id)`.
- `src/db/target.ts` (resolves dev/test URLs, refuses to mix them), `src/db/ssl.ts` (pins `sslmode=verify-full`, the behaviour pg 8 already applies to `require`).
- `src/domain/countries.ts`: the seven countries and their currencies. `src/domain/labels.ts`: display labels.
- `src/domain/offer-fields.ts`: field keys and zod schemas (cost-relevant subset now; slice 03 adds the rest).
- `src/domain/offer-terms.ts`: stored fields → calc inputs (confirmed/corrected only; pending, missing and null are not counted).
- `src/domain/calc/index.ts`, `money.ts`, `fx.ts`, `costs.ts`, `tender.ts` (per-offer aggregation, group-level fees), `benchmark.ts` (median, latest-year sample; slice 07 extends it), `types.ts`.
- `src/domain/calc/*.test.ts`, `src/domain/calc/worked-example.test.ts`.
- `src/domain/calc/format.ts`: `formatDecimal(d, dp)`, `formatMoney(amount, currency)`, `formatPct`, `formatRate`, `formatScore` (rounding only here; used by formula strings and the UI).
- `src/lib/mode.ts`: `getLlmMode(): { mode: "offline" | "live"; missing: string[] }`.
- `src/components/app-header.tsx` (header, demo label, mode badge, footer), `src/components/tender-nav.tsx`, `src/components/cost-cell.tsx` (EUR total with formula and rate inline, breakdown on demand).
- `src/app/tenders/page.tsx`, `src/app/tenders/[id]/layout.tsx`, `src/app/tenders/[id]/page.tsx`, `src/app/tenders/[id]/costs/page.tsx`, `src/app/tenders/[id]/loading.tsx`, `src/app/tenders/error.tsx`, `src/app/tenders/not-found.tsx`.
- `seed/data/users.ts`, `seed/data/tender.ts`, `seed/data/benchmarks.ts`, `seed/data/offers.ts` (single source of offer facts for seed, documents and fixtures), `seed/seed.ts`, `seed/run.ts`, `seed/ids.ts` (deterministic UUIDs, seed clock).
- `vitest.config.mts`, `tests/support/test-db.ts` (guard + migrate + seed test branch; global setup for Vitest and Playwright), `tests/integration/cost-inputs.test.ts`.
- `playwright.config.ts`, `tests/e2e/demo-path.spec.ts`.

Modify:
- `next.config.ts`: remove `cacheComponents`, `partialPrefetching` (D13).
- `src/app/page.tsx`: redirect to `/tenders`.
- `src/app/layout.tsx`: header, label, badge.
- `package.json` scripts: `typecheck`, `test`, `test:e2e`, `db:generate`, `db:migrate`, `db:migrate:test`, `db:seed`, `db:seed:test`.
- `.env.example`: add `DATABASE_URL_UNPOOLED`, `ENABLE_LIVE_LLM`, `ANTHROPIC_API_KEY`, `LLM_MODEL` (empty values, comments).
- `AGENTS.md`: append project conventions (from the plan README) below the Next.js block.

## Schema

```
users(id uuid pk, name text, title text, role text check in (procurement, marketing, media, brand_crm, legal), can_approve bool)
tenders(id uuid pk, title text, type text check in (rfq, rfp, pitch_brief), category text check in (media_buying, creative, production, sponsorship, crm_tooling),
        status text check in (draft, open, evaluation, recommended, approved), is_sample bool not null default false /* D22 */, contract_months int, requested_payment_days int,
        max_notice_days int, audit_rights_required bool, savings_baseline_eur numeric(18,2), savings_baseline_label text,
        scenario_low_pct numeric(5,2) default -20, scenario_high_pct numeric(5,2) default 20,
        coordination_cost_eur numeric(18,2) default 0, created_at timestamptz)
tender_countries(tender_id fk, country_code text, currency text, annual_budget_local numeric(18,2), pk(tender_id, country_code))
tender_channel_splits(tender_id, country_code, channel text, pct numeric(5,2), pk(tender_id, country_code, channel))
tender_fx_rates(tender_id, currency text, rate_per_eur numeric(18,6) check > 0, rate_date date, source_label text, pk(tender_id, currency))
tender_reference_cpms(tender_id, country_code, channel, cpm_local numeric(18,4), source_year int, sample_size int,
        override_cpm_local numeric(18,4) null, pk(tender_id, country_code, channel))
benchmark_records(id uuid pk, metric text check in (cpm, commission_pct, fee_annual, day_rate), country_code text, channel text null,
        role text null, year int, value numeric(18,4), currency text null, kind text check in (quoted, contracted),
        source_label text, source_offer_field_id uuid null, recorded_on date)
agencies(id uuid pk, name text unique, scope text check in (group, local), home_country text null)
offers(id uuid pk, tender_id fk, agency_id fk, countries text[], received_on date, extraction_label text, unique(tender_id, agency_id))
offer_fields(id uuid pk, offer_id fk, country_code text null /* null = group level */, field_key text,
        value jsonb null /* null = not stated */, review_status text check in (pending, confirmed, corrected),
        reviewed_by uuid fk users null, reviewed_at timestamptz null, unique(offer_id, country_code, field_key))
```

Offer field keys used by this slice (zod in `offer-fields.ts`): `pricing_model`, `commission`, `fixed_fee_annual`, `retainer_monthly`, `cpm.<channel>`, `rebate_pass_back` (`{ passBackPct: string | null, policy: "passed_back" | "retained" | "undisclosed" | "none" }`). There is no `fee_scope` field: a fee stored with `country_code` null is a group-level fee, and the scope is derived from that.

## Function signatures (`src/domain/calc`)

```ts
type Currency = "CZK" | "PLN" | "RON" | "EUR";
type Channel = "tv" | "online_video" | "display" | "paid_social" | "ooh";
type FxRate = { currency: Currency; ratePerEur: Decimal; date: string; source: string };
type Line = { label: string; amount: Decimal; currency: Currency; formula: string };
type Missing = { field: string; countryCode: string | null; reason: "not_stated" | "pending_review" | "tier_mode_not_stated" | "group_level_fee" };
type CountryCost =
  | { status: "complete"; countryCode: string; currency: Currency; lines: Line[]; totalLocal: Decimal; totalEur: Decimal; fx: FxRate }
  | { status: "incomplete"; countryCode: string; currency: Currency; lines: Line[]; missing: Missing[] };

scenarioFactor(adjustPct: Decimal): Decimal;                                  // 1 + pct/100
referenceImpressions(budget: Decimal, splitPct: Decimal, refCpm: Decimal, factor: Decimal): Decimal;
mediaCost(imps: Record<Channel, Decimal>, cpms: Record<Channel, Decimal | null>): { cost: Decimal; missing: Channel[] };
commission(media: Decimal, c: { tiers: { upTo: Decimal | null; ratePct: Decimal }[]; mode: "marginal" | "whole_volume" | "not_stated" | "single" }): Decimal | null;
remuneration(model: PricingModel, inputs: RemunerationInputs, media: Decimal): { amount: Decimal; lines: Line[] } | { missing: Missing[] };
toEur(amount: Decimal, fx: FxRate): { eur: Decimal; formula: string };       // "9,796,800.00 CZK / 25.000000 CZK per EUR"
countryCost(input: CountryCostInput, factor: Decimal, fx: FxRate): CountryCost;
groupCost(countries: CountryCost[], groupLevelLines: Line[]): { status: "complete" | "incomplete"; totalEur: Decimal; completeCount: number; countryCount: number; partialEur: Decimal };
```

Group-level fee: `countryCost` returns incomplete with reason `group_level_fee` for the remuneration part; `groupCost` adds the group fee once. The offer is marked `excludedFromMix` (used in slice 02).

## Validation rules

- Splits per country sum to 100 (seed assertion and DB-independent check in `seed/run.ts`).
- FX rate > 0; one rate per currency used by the tender; EUR rate = 1.
- Channel with budget share 0 does not need a CPM.
- A field counts only when `review_status` is `confirmed` or `corrected`. `getCostInputs` passes pending fields as missing with reason `pending_review`; the UI says "Awaiting buyer confirmation". Seeded cost fields are confirmed (D8), so seeded totals are complete.
- Seed refuses to run against a URL equal to `TEST_DATABASE_URL` unless `DB_TARGET=test`, and vice versa.

## UI states

- `/tenders`: empty state "No tenders yet" (only reachable on an unseeded DB, with the seed command shown); error boundary `error.tsx` with retry.
- Tender overview: offer cards; an offer with any incomplete country shows "Incomplete (k/7 countries)" instead of a total.
- Costs page: scenario switch via `?scenario=low|expected|high` (server-rendered, link-based, works without JS).
  - "Group totals" strip above the table (D23): one card per offer with its group total in EUR and its coverage ("All 7 countries" / "Poland only"); the cheapest offer covering every country is marked "Cheapest group-wide network" for the selected scenario (`cheapestFullCoverage`). Local agencies are compared per country in the table.
  - Table: one row per country, columns per offer, headers with currency ("Total (EUR)"). Each EUR cell shows the formula and FX rate inline, breakdown on expand (`<details>`). Cost notes (retained rebate, group-level fee, …) appear once per offer as a pill in the column header, with "(n of m countries)" when they do not apply everywhere; cells keep a small labelled marker. Incomplete cells show "Incomplete" and each missing item, never 0. Group row: total or "Incomplete (6/7)" with the partial sum labelled.
  - Reference plan: one channel-split bar per country (labelled `role="img"` with the percentages), then a table per country with the formula per cell.
- `loading.tsx` skeletons for tender pages.

## Tests

Unit (`src/domain/calc`):
- Worked example from the plan README, all numbers, all three scenarios.
- Commission: single rate; marginal tiers below, at and above a threshold; whole-volume tiers at each band; `not_stated` returns null.
- Retainer ×12; fixed fee constant across scenarios; mixed sum.
- Rebate: passed back subtracted; retained and undisclosed not subtracted.
- Incomplete: missing CPM for a channel with budget; channel with 0% split and no CPM stays complete.
- Group-level fee: country incomplete with `group_level_fee`, group total includes the fee once.
- Currency: CZK, PLN, RON and EUR conversions with the formula string; no float drift (e.g. 0.1 + 0.2 style sums in Decimal).
- Seed sanity (pure): each seeded country split sums to 100.

Integration (`tests/integration`, test branch): migrate + seed twice (idempotent: row counts unchanged), `getCostInputs` returns 4 offers × their countries, Ombrevale CZ expected total equals the pure-function result.

E2E (`tests/e2e/demo-path.spec.ts`, no API key): open `/`, reach tender, see 4 offer cards, open Costs, switch to Low and High, see "EUR" headers and a formula with "CZK per EUR"; demo label and "Offline" badge visible.

## Verification

```sh
npm run db:migrate && npm run db:seed && npm run db:seed   # second run: no changes
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npm run dev   # walk: / → tender → 4 offers → Costs → Low/Expected/High
```

## Definition of done

- All commands above pass; seed is idempotent.
- Costs page shows per-country and group EUR totals with formula and rate for every converted number; scenario switch works.
- No float in money code (`rg -n "parseFloat|Number\(" src/domain` returns nothing relevant).
- `.env.example` lists every variable read; tracker row 01 ticked; PR opened with the five-line summary.
