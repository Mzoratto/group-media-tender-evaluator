# Slice 07b: Country view

Owner request after PR #8; decisions D40–D44 (README). Part of the MVP; built after PR #9. Existing slices keep their numbers.

## Scope and user flow

A country switch sits in the tender header: "All countries" plus one button per country in the tender's scope, as codes on small screens (CZ, SK, PL, RO, HR, ME, LT) and full names from `sm` up. Exactly one is active, marked with `aria-current` and a filled style. The choice lives in the URL (`?country=PL`, `?country=all`) and is carried by every tab link, so a filtered view can be linked and stays active while moving between tabs.

With a country selected, every tender tab shows only that country: offers that cover it, cost in local currency with EUR beside it and the rate shown, scores, flags and the Legal checklist. Group-level items (award scenarios, group totals, fees quoted only at group level, hand scores per agency, overall scores, the memo) stay visible in a section labelled "Group level"; nothing is silently filtered.

Each user has an optional home country. With no `country` parameter, a tender opens in the acting user's home country, or "All countries" when they have none. Switching user drops `country` from the URL so the new user's default applies. Changing a home country is audited.

## Decisions (recorded in README)

- D40: URL and default. `?country=<code>` filters; `?country=all` is an explicit all-countries choice; no parameter means the acting user's home country (if the tender covers it) else all. An unknown or out-of-scope code falls back to all, with a note. The header switch replaces the offers and scoring pickers.
- D41: What filters and what is "Group level". Filtered: per-country rows, cells, fields, checklist items and flags that carry a country. Labelled "Group level" and never filtered: anything computed across countries or stated once per offer.
- D42: Users. Optional `users.home_country`. The six group users have none. Two local users are added: a marketing manager for Poland and one for Romania (role `marketing`, not approvers). They can score quality criteria and send items to Legal; they cannot make the procurement proposal (procurement role only) or approve (not approvers). Changing a home country writes an audit row (entity "user", field "home_country").
- D43: Offers tab in "All countries": one pricing section per country, collapsible, expanded by default when the country has a flag or a field still to review.
- D44: Maths. The calc module may return local-currency amounts beside EUR where it does not already; no calculation may change and the pinned totals stay as they are. (Country costs already carry `totalLocal` and `fx`.)

## Per tab, with a country selected

| Tab | Filtered to the country | Group level (labelled) |
|---|---|---|
| Overview | offer cards of offers covering it, each with that country's cost (local, EUR, rate) and price score; the country's row in "Countries in scope" | tender facts; expected group total and overall score per offer; network score comparison |
| Offers | offer cards covering it; "Pricing in X" matrix | "Terms for the whole offer" matrix |
| Offer detail | the offer's fields for that country (or a note if the offer does not cover it, with a link to all countries) | group-level fields; the document |
| Costs | the country's row (each cell: local total, EUR, rate); its reference plan and channel split | group totals, best mix, network comparison, group-level fees, FX settings |
| Scenarios | the country's row of the country × scenario table, with its winner and runner-up | scenario cards and totals, coordination cost, settings |
| Scoring | the country's weighted-score column; "Scores in X" price cells | criteria; overall scores; award options by score; hand scores (per agency, D4); tolerance setting |
| Compliance | offers covering it; flags with that country; that country's checklist items | flags without a country (today all flags); the waiting-for-Legal count counts only what is shown |
| Memo | — | the whole memo, unfiltered (its hash and approval cover the whole tender) |

In "All countries" every page stays as today, except the offers tab (D43) and the switch.

## Files

Create:
- `src/lib/country-view.ts`: `resolveCountryView(raw, user, tenderCountries)` → `{ country: string | null; explicit: boolean; note?: string }`; `withCountry(href, view)`.
- `src/components/country-switch.tsx` (client): reads `useSearchParams`, gets the tender's countries and the user's home country from the layout.
- `src/components/group-level.tsx`: the "Group level" section wrapper (`data-scope="group"`, visible label).
- `src/app/account/page.tsx` + action: the acting user's profile with a home-country select (audited).
- `src/db/mutations/users.ts`: `setHomeCountry`.
- Tests: `src/lib/country-view.test.ts`; `tests/integration/country-view.test.ts`; `tests/e2e/country-view.spec.ts`.

Modify: tender layout (switch), `tender-nav.tsx` (carry `country`), every tab page, `scenario-switch.tsx` (keep `country`), offer-review redirect (keep `country`), role switcher (drop `country` after a switch), users schema and seed, `getCurrentUser`/`AppUser` (home country), header (link to the account page).

## Schema

- `users.home_country text null`, check against the seven country codes (migration 0013).
- No change to scores, flags or checklist tables: they already carry what is needed.

## Validation rules

- The memo, approvals and the memo hash ignore the country view.
- Totals in a country view equal that country's row in the all-countries view; no figure is recomputed for the view.
- Server actions keep the current `country` in the URL; switching user removes it.

## Tests

- Unit: `resolveCountryView` (explicit code, `all`, no parameter with and without home country, home country outside the tender's scope, unknown code); `withCountry` keeps other parameters.
- Integration: `setHomeCountry` writes an audit row and refuses an unknown code; the local users cannot propose or approve and can score.
- E2E (own seeded state, D-independent):
  - The switch shows codes at 390 px and names at 1280 px; exactly one active; the choice survives moving across all tabs.
  - For PL on every tab: outside `[data-scope="group"]` the page shows no other country's name or currency.
  - Totals in the PL view equal the PL row in the all-countries view (costs, scenarios, scoring).
  - Switching to the Poland marketing manager opens the tender in PL; switching back drops the parameter; `?country=all` shows all.
  - The offers tab in "All countries" shows one collapsible section per country, with the right ones expanded.

## Definition of done

- Every tender tab honours the view; group-level items are labelled; the two local users exist; changing a home country is audited.
- Tracker row 07b ticked; PR opened.
