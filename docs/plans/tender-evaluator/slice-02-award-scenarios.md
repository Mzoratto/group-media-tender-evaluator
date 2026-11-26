# Slice 02: Award scenarios, role switcher and audit log

## Scope and user flow

Demo step 4. On `/tenders/[id]/scenarios` the user sees each group-wide network alone (Ombrevale, Tessaride) and the best mix, per scenario (low / expected / high): which agency wins each country, country totals in EUR, group total, and the saving of the best mix versus the cheapest single network in EUR and %. Two notes on screen: "The best mix is chosen on cost only." and "The coordination cost changes the best-mix total only, not the score."

This slice also brings the first edits, so it brings the role switcher and the audit log (moved from slice 03, see plan README):
- Header role switcher: select one of six seeded users; stored in cookie `gmte_user` (user id). Default: Petra Valentová. Footer note: "Role switcher for the demo. Not access control."
- `/audit`: who changed which value, old value, new value, when; filter by tender and entity.
- Editable, audited: coordination cost per additional agency (EUR), scenario low/high percentages, FX rates (rate, date, source label), reference CPM override.

Scenario scores are added in slice 05 (no scores exist yet); the scenario table has the score column from slice 05 on.

## Dependencies

Slice 01.

## Files

Create:
- `src/db/schema/audit.ts`: `audit_log`.
- `src/db/audit.ts`: `recordChange(tx, change: AuditChange): Promise<void>`, `withAudit<T>(actor: User, fn: (tx, audit) => Promise<T>): Promise<T>`.
- `src/lib/current-user.ts`: `getCurrentUser(): Promise<User>` (cookie, fallback to default user), `setCurrentUser(userId)` server action.
- `src/components/role-switcher.tsx` (client component, form POST to server action; works without JS via `<form>`).
- `src/domain/calc/scenarios.ts`: award scenario maths.
- `src/domain/calc/scenarios.test.ts`.
- `src/db/queries/scenarios.ts`: `getScenarioInputs(tenderId)`.
- `src/app/tenders/[id]/scenarios/page.tsx`, `src/app/tenders/[id]/scenarios/actions.ts` (`updateCoordinationCost`, `updateScenarioPercentages`).
- `src/app/tenders/[id]/costs/actions.ts` (`updateFxRate`, `overrideReferenceCpm`, `clearReferenceCpmOverride`).
- `src/app/audit/page.tsx`, `src/db/queries/audit.ts`.

Modify: `src/app/layout.tsx` (switcher, footer note), costs page (edit forms for FX and reference CPM), tender sub-nav, `tests/e2e/demo-path.spec.ts`.

## Schema

```
audit_log(id uuid pk, at timestamptz default now(), user_id uuid fk users, user_name text /* denormalised for display */,
          tender_id uuid null, entity text, entity_id text, field text, old_value jsonb null, new_value jsonb null, note text null)
index audit_log(tender_id, at desc)
```

## Function signatures

```ts
type OfferCountryCost = { offerId: string; agencyId: string; agencyScope: "group" | "local"; excludedFromMix: boolean; cost: CountryCost };
type ScenarioResult = {
  kind: "network_alone" | "best_mix";
  agencyId: string | null;                 // null for best mix
  perCountry: { countryCode: string; offerId: string | null; status: "complete" | "incomplete"; totalEur: Decimal | null }[];
  coordinationCostEur: Decimal;            // best mix: cost × (agencies − 1); networks: 0
  totalEur: Decimal | null;                // null when any country is incomplete
  agencies: string[];
};
awardScenarios(costs: OfferCountryCost[], countries: string[], coordinationCostEur: Decimal): ScenarioResult[];
bestMixSaving(results: ScenarioResult[]): { cheapestNetworkId: string; savingEur: Decimal; savingPct: Decimal } | null;
```

Rules:
- Network alone: only agencies with scope `group`; a country that agency did not price or priced incompletely makes the scenario incomplete (shown, not hidden).
- Best mix: per country, the lowest complete `totalEur` among offers not `excludedFromMix`; ties broken by agency name (deterministic) and noted on screen.
- If no complete offer exists for a country, the best mix is incomplete for that country.

## Validation rules

- Coordination cost: decimal ≥ 0, max 2 decimals, EUR.
- Scenario percentages: low in [−90, 0], high in [0, 300], up to 2 decimals.
- FX rate: > 0, up to 6 decimals; date not in the future; source label 1–80 chars; EUR row not editable.
- Reference CPM override: > 0; clearing restores the benchmark median.
- Every successful mutation writes one audit row per changed field in the same transaction; no-op saves write nothing.
- Cookie value must be a seeded user id; otherwise fall back to the default user.

## UI states

- Scenarios: scenario switch shared with costs (`?scenario=`). Incomplete scenario: total shows "Incomplete" and the missing countries. Ties: note. Coordination cost form shows inline errors; success toast-free (page re-renders with new totals and the audit row link).
- Audit: empty state "No changes recorded yet"; pagination 50 rows.
- Role switcher shows the current name and title in the header on every page.
- Costs page "Group totals" strip (built in slice 01): add a best-mix card with its per-country winners and the saving versus the cheapest group-wide network (EUR and %), for the selected scenario. The strip keeps marking the cheapest single network.

## Tests

Unit: network-alone totals; best mix picks per-country minimum; coordination cost × (n − 1) added to total only; incomplete country propagates; group-level-fee offer excluded from mix with note flag; tie-break deterministic; `bestMixSaving` against the cheaper network for each scenario.
Integration: seeded tender gives the expected-scenario winners (Ombrevale CZ/HR/ME/LT, Tessaride SK, Wrzosmark PL, Oltenvia RO) and pins the exact best-mix saving for low, expected and high (replacing the ≈ figures in the plan README; any change to the ≈ 5% gap or the low-scenario flip is reported in the PR); `updateCoordinationCost` writes one audit row with old/new; FX edit changes EUR totals and writes audit rows.
E2E: Scenarios page shows two networks + best mix and both notes; switch user to Martin Krejčí, change coordination cost, see it on `/audit` with his name.

## Verification

```sh
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npm run dev   # walk: Scenarios (all three), edit coordination cost as another user, check /audit
```

## Definition of done

- Best mix differs from the cheapest network on the seeded data and the saving is shown in EUR and %.
- Every edit in this slice appears in `/audit` with user name, old and new value, time.
- Plan README seed table updated with exact figures; tracker row 02 ticked; PR opened.
