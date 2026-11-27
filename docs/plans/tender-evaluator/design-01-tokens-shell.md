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
