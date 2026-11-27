# DS1: Design tokens and shell

Owner design brief after PR #10 (D47, D48, D52). Restyle on top of what exists; no calculation changes; every figure from existing data or an existing pure function (plus the approved `quartiles`). Visual reference: `docs/design/reference.dc.html` (look and structure only; its data is placeholder).

## Scope

- **Tokens, defined once** in `src/app/globals.css` (`@theme`): colours (carbon, page, card, card border, sub-surface, muted, accent, input border, status pairs warning / ok / ask / dark), radii (card 16 px, control 12 px), type (Inter, label size and weight, heading weights). Shared utilities for card, section bar, pill, button, label, focus. No one-off hex values in components.
- **Inter, self-hosted** through `next/font/local` from the `@fontsource-variable/inter` package (OFL); no request to Google at build or run time.
- **Sidebar** (about 250 px, carbon): accent monogram and product name; pill tabs Active tenders, Agencies, Rate benchmarks, Audit log, Checklists, with count badges where one exists; at the bottom "DEMO · FICTIONAL DATA", the offline/live mode badge and the acting user (initials in an accent-outlined circle) opening the user menu (role switcher, profile and home country). Phone width: top bar with a menu button. The header navigation is removed (one navigation system).
- **Routing**: `/tenders` opens the first active non-sample tender. The tender overview is replaced by the workspace in DS2; in DS1 the overview keeps its content, restyled, and the budget table moves to Costs.
- **Agencies page** (new): one card per agency (name, scope badge, quoted pricing headline, annual cost on the expected scenario, weighted score) from existing queries. No agency "type" (D-point 5).
- **Rate benchmarks**: table with lower quartile, median, upper quartile and record count per metric, country and channel or role, latest year; D52 thresholds; method stated on the page. The record list stays beneath.
- **Audit log**: one row per change with who, when and a carbon chip "old → new".
- **Existing tender tabs** (Offers, Costs, Scenarios, Scoring, Compliance, Memo) take the design language: cards, section bars, pills, type. Content unchanged.
- Carried in: the offer summaries and scope labels (`399e6af`), and the navigation test fix.

## Tests

- Unit: `quartiles` (odd and even counts, five records, interpolation, unsorted input).
- E2E: the demo path passes; sidebar navigation reaches every page and the user menu switches users; phone top bar opens the menu with the keyboard.
- Checks at 390, 768 and 1440 px; keyboard focus visible; before and after screenshots at 1440 px.

## As built

- **Reference file**: `docs/design/reference.dc.html` was not in the repository while this was built (checked on the branch and on `origin/main`). Tokens, spacing and structure follow the brief's written values; adjust once the file lands.
- **Tokens** (`src/app/globals.css`): carbon `#0F1115` (plus `carbon-deep` for the nav well and `carbon-raised` for hover), page `#F4F5F7`, card white with `#E2E5EA` line, sub-surface `#F7F8FA`, muted `#646B7A`, input border `#878E9C` (3.29:1 on white), accent `#FF6A1A` (background with carbon text, or text on carbon only), status pairs warn / ok / ask, `danger` for form errors. Utilities: `card`, `label-caps`, `section-bar`, `pill` + `pill-warn|ok|ask|dark`, `pill-sentence` (a pill holding a sentence: normal case, wraps as a box), `btn` + `btn-primary|accent|secondary` (disabled: flat, dashed, muted text), `field`. Focus: carbon outline on light surfaces, accent inside `.on-carbon`.
- **Contrast measured**: carbon on accent 6.59:1; muted on white 5.35, on page 4.90, on sub-surface 5.03; pills 7.08 / 7.07 / 9.90; white on carbon 18.90.
- **Shell**: `src/components/shell/` (`sidebar.tsx`, `shell-frame.tsx`, `nav-links.tsx`), counts from `src/db/queries/shell.ts` (non-sample tenders, agencies in them, benchmark records, audit rows, active checklist items). One sidebar in the page: fixed from `lg`, under a phone top bar below that; Escape closes it and returns focus to the Menu button; a navigation closes it; without JavaScript it stays visible. Below 420 px the top bar shows the monogram only (the name stays for screen readers). The old header (`app-header.tsx`) is gone.
- **Tender switcher** (`src/components/tender-switcher.tsx`): one chip per tender above the tender header, active in carbon, sample tenders apart and dashed. Reference IDs on the chips come with DS2 (D49).
- **Routing**: `/tenders` answers 307 to the first active non-sample tender (its own loading screen removed so the redirect is a real HTTP redirect); empty state when there is none.
- **Agencies** (`src/app/agencies/page.tsx`): per agency and tender, quoted pricing (links to the offer), expected annual cost (links to Costs), weighted score (links to Scoring).
- **Rate benchmarks**: `summariseBenchmarks` (`src/domain/benchmark-summary.ts`) groups like with like with the same scopes as the median comparisons (D37), latest year (D18), quartiles from 5 records, median only from 3–4, "Insufficient data" below 3 (D52). Computed from the records matching the filters. Numbers now format through `formatDecimal` (the page used floats before).
- **Restyle**: every tender tab, the offer review page, checklists, profile, error and not-found pages use the tokens; no palette classes or hex values remain in components. Content, accessible names and print rules unchanged. The "Countries in scope" budget table moved from the overview to Costs.
- **Tests**: unit `quartiles` and `summariseBenchmarks`; e2e `shell.spec.ts` (sidebar reaches every page with `aria-current`, user menu switches users and opens the profile, phone menu by keyboard with no sideways scroll), `/tenders` 307 in `status-codes.spec.ts`, benchmarks summary row; existing specs use the `chooseUser` helper (`tests/e2e/act-as.ts`).
- **Screenshots**: on the orphan branch `design-screenshots` (folder `ds1/`), kept out of `main` so its history stays small: `before-*.png` from `main` at 35344b0, `after-*.png` from this branch, 1440 px, full page.
