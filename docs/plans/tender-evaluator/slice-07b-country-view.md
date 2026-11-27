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

## As built

- **Resolution** (`src/lib/country-view.ts`): `resolveCountryView(raw, homeCountry, tenderCountries)` → `{ country, param, note? }`; `param` is the explicit choice links carry ("PL" or "all"), null when the view came from the user's default, so links then add nothing and each page resolves the default again. `withCountry(href, param)` adds it and keeps other parameters. Pages call `getCountryView(tenderId, searchParams.country)` (`src/lib/tender-country-view.ts`).
- **Switch** (`src/components/country-switch.tsx`): a client component in the tender layout (layouts get no search parameters), given the tender's countries (`getTenderCountries`, cached) and the acting user's home country. Codes below `sm`, names from `sm` up, `aria-label` always the full name, `aria-current="true"` on the one active choice. Hidden for a tender with one country (the sample tender). `TenderNav` and `ScenarioSwitch` carry `country`; review steps keep it through their redirect and pick the next field among the visible ones.
- **Group level** (`src/components/group-level.tsx`): `GroupLevel` wraps what is not filtered, with `data-scope="group"` and the label "Group level · not filtered by country"; print-neutral. Table footers and cells that are group level carry `data-scope="group"` and a small label.
- **Tabs**: as planned. Details: the overview card shows the country's cost (`LocalAndEur`: local, EUR and the rate formula) and weighted score, with group totals and overall scores in a group-level table; the scenarios country row takes each option's own `CountryCost` (the same objects the totals are built from; nothing recomputed); scoring in "All countries" lists the price score per country in the price row and overall scores in the last row; offer cards count only the country's and whole-offer fields; the offer document is group level.
- **Offers in "All countries" (D43)**: `<details>` per country, open when a field of that country is pending or a flag carries that country; the summary says how many ("1 to review"). In the seeded state everything is reviewed and every flag is group level, so all sections start closed.
- **Users (D42)**: migration 0013 adds `users.home_country` (check against the seven codes). Two local users: Zofia Brzezińska (Marketing Manager Poland) and Ilinca Vrânceanu (Marketing Manager Romania), role `marketing`, not approvers: the existing role checks already let them score and send to Legal and refuse the proposal and approval. `/account` sets the acting user's home country (`setHomeCountry`, audited as entity "user", field "home_country"); the header shows "Home country: PL" next to the role switcher.
- **Switching user** sends a hidden `returnTo` (the current URL without `country`) and the action redirects there (same-site paths only), so it works without JavaScript too.
- **Maths (D44)**: no change; country costs already carried `totalLocal` and `fx`.
- **Tests**: unit `country-view.test.ts` (8); integration `country-view.test.ts` (home countries seeded, audited change, local users' permissions); e2e `country-view.spec.ts` (switch at 390 and 1280 px and across all tabs; no other country's name or local currency outside group-level blocks on all seven tabs and an offer detail, with a control that the check can fail; PL totals equal the PL row in "All countries" on costs, scenarios and scoring; home-country default, `?country=all`, switching user; D43 sections). The demo path and four-eyes tests pick "Czech Republic" in the header before scoring (the scoring page's own picker is gone).
