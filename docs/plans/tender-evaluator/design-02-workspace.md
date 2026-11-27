# DS2: Evaluation workspace

Owner design brief after PR #10 (D47–D54), and the follow-ups after PR #11. The tender page `/tenders/[id]` becomes the evaluation workspace (D48). Visual reference: `docs/design/reference.dc.html` (look and structure only; its data is placeholder). No calculation changes: every figure comes from existing data or an existing pure function.

## Scope

- **Tender switcher with the stored reference** (D49): `tenders.reference`, format `DEMO-<year>-<nn>`, seeded (`DEMO-<year+1>-01` main, `-00` sample), set later by the slice 08 form.
- **Summary card**: whole-tender figures (lowest single-network total, best mix against it, offers received: D51 says "received" until an exclusion feature exists), what is still open, and the evaluation weights with the date the criteria were fixed (D50): "Fixed before offers were opened" only when that date precedes every offer received; otherwise the warning "Criteria changed after offers were received", also listed among the memo's open points.
- **Control bar**: matrix or clarifications log; the cost shown in every column (normalised annual cost or raw quote); the scenario. Links, so the state is in the URL.
- **Comparison matrix**: one column per offer; weighted score; commercial (cost, pricing model, rebates); quality (each hand-scored criterion); terms (commercial-terms score, payment terms, term and renewal, audit rights, creative work and data, contract flags). Every value links to its quoted passage, or to its formula and rate.
- **Read-only offer drawer**: figures with their sources, terms with their quotes and flags, the committee's scores and comments, the flags with their Legal review state. Closes with its button and with Escape and gives focus back.
- **Clarifications shell**: heading and empty state only; the log comes with DS4.

## Rules carried

No rank numbers or award icons; near-ties read "Effectively equal" with the gap (D24). In a country view the matrix shows only the offers covering that country and nothing from another country; whole-offer rows say so (D41, D45). Nothing states legality.

## As built

- **Data** (migration `0014_tender_reference_criteria_fixed`): `tenders.reference` (not null, unique, format check) and `criteria.fixed_on` (date, not null). Existing rows are backfilled in the migration (references numbered per creation year; criteria dates from the tender's creation) before the not-null constraints. Applied to dev and test; production waits for the owner (D26).
- **Pure functions**: `criteriaFixedStatus` (`src/domain/criteria-status.ts`: latest criterion date against the earliest offer; the same day counts as after), `workLeft` and `sectionWeights` (`src/domain/workspace.ts`), all with unit tests. The memo gains `openPoints` only when there is one, so existing memo hashes and approvals stay current.
- **Components** (`src/components/workspace/`): `model.ts` (view model and source links), `summary-card.tsx`, `control-bar.tsx`, `matrix.tsx`, `drawer-content.tsx`, `offer-drawer.tsx` (client: native modal `<dialog>` per offer; Escape is the dialog's own cancel; every close returns focus to the opener), `clarifications.tsx`.
- **Header**: the tender header is a card with the reference, type, category, status and countries; the tender tabs sit inside it; the first tab is "Workspace". The Costs table has an anchor per offer column and the Scoring matrix one per criterion, for the workspace's links.
- **First screen**: at 1280 × 900 the four offers' names, weighted scores and normalised costs are in view without scrolling (e2e), and the raw quotes are one toggle away on the same screen.
- **Not taken from the reference**: blind mode and negotiation rounds (DS3, DS4); the "admitted" wording (D51); a "cheapest network" label naming one offer (D24); fonts from Google (D47).
- **Tests**: unit `criteriaFixedStatus`, memo open point, `workLeft`, `sectionWeights`, seed reference format; e2e `workspace.spec.ts` (reference and criteria date with the warning case and the memo open point; cost toggle on every column; every matrix value links to its source; country view; drawer button, Escape and focus return; no rank or award wording; clarifications empty state), and the country-view first-screen test rewritten for the matrix.
