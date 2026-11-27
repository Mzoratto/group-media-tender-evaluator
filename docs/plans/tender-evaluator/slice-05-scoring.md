# Slice 05: Scoring and evaluation

## Scope and user flow

Demo step 5. `/tenders/[id]/scoring` shows a matrix of criteria × agencies:
- **Price** (commercial, formula): per country, `5 × lowest complete total / this offer's total` on the expected scenario, with the formula and both totals shown. Not editable.
- **Hand-scored criteria** (Commercial terms; Strategic & media approach; Team & local market expertise; Data, tools & reporting): each scorer gives 1–5 per agency with a required comment. Cells show mean, spread (max − min) and number of scorers; expanding shows each score, comment and scorer.
- Beside the Commercial terms score field: that offer's related flags (payment terms, notice period, audit rights) with their quotes (D5).
- **Weighted score** per offer and country (0–100), and the scenario scores (budget-weighted) on `/tenders/[id]/scenarios`.

LLM suggestions: a suggested score shows as a dashed "Suggestion" chip with the model's reasoning and label ("saved (hand-prepared)" offline). It does not count. A person accepts it (score = suggestion) or changes it (own score); both need a comment. The log records suggestion and final value. Seeded: one pending suggestion (Tessaride, Strategic & media approach, suggested 4) and the rest of the scores entered by Tomasz Zieliński, Ivana Horvat and Ana Popescu (Petra scores Commercial terms).

## Dependencies

Slice 02 (scenarios, audit), slice 04 (flags beside Commercial terms).

## Files

Create:
- `src/domain/calc/scoring.ts`, `src/domain/calc/scoring.test.ts`.
- `src/db/schema/scoring.ts`: `criteria`, `scores`, `score_suggestions`.
- `src/db/queries/scoring.ts`: `getScoringMatrix(tenderId)`.
- `src/app/tenders/[id]/scoring/page.tsx`, `actions.ts` (`submitScore`, `acceptSuggestion`, `changeSuggestion`).
- `src/components/score-cell.tsx`, `src/components/suggestion-chip.tsx`.
- `seed/data/scores.ts`, `seed/suggestions/tessaride-strategy.json` (label "saved (hand-prepared)").

Modify: scenarios page (score column, budget-weighted), `seed/run.ts`, tender overview (weighted score per offer).

## Schema

```
criteria(id uuid pk, tender_id fk, name text, kind text check in (commercial, quality), method text check in (price_formula, hand_scored),
         weight int check 0..100, sort int)
  -- app check: weights per tender sum to 100; exactly one price_formula criterion
scores(id uuid pk, tender_id fk, agency_id fk, criterion_id fk, scorer_id fk users, score int check 1..5, comment text not null,
       suggestion_id uuid null, created_at, updated_at, unique(agency_id, criterion_id, scorer_id))
score_suggestions(id uuid pk, tender_id fk, agency_id fk, criterion_id fk, suggested_score int check 1..5, reasoning text,
                  source_label text, model text null, status text check in (pending, accepted, changed),
                  resolved_by uuid null, resolved_at timestamptz null, final_score int null, final_comment text null)
```

## Function signatures

```ts
commercialScore(total: Decimal, lowestComplete: Decimal): Decimal;            // 0 < result ≤ 5
aggregateScores(scores: number[]): { mean: Decimal; spread: number; n: number } | null;
weightedScore(parts: { weight: number; score: Decimal | null }[]): { value: Decimal; missing: string[] };  // Σ weight × score / 5
countryScores(input: CountryScoreInput): Map<string /*country*/, Map<string /*offer*/, { weighted: Decimal | null; missing: string[] }>>;
scenarioScore(perCountry: { countryCode: string; weighted: Decimal | null; budgetEur: Decimal }[]): Decimal | null;  // null if any country lacks a score
```

Rules:
- Price score per country uses the expected scenario, regardless of the scenario switch, and says so.
- A weighted score with any criterion missing (no scores yet, or incomplete price) shows "Incomplete: missing …" instead of a number.
- Hand-scored criteria apply the agency's score in every country it covers (D4).

## Validation rules

- Score integer 1–5; comment 10–1000 chars; one score per scorer, agency and criterion (re-submitting updates it, audited with old/new).
- Accept/change a suggestion: comment required; change requires a score; status moves from `pending` only once; audit row records suggestion value, final value, and who.
- Users with role `legal` cannot score (shown with reason); everyone else can.

## UI states

- Matrix: empty cells "Not scored yet" with the user's score button; spread ≥ 2 highlighted as "scorers disagree".
- Suggestion chip: pending (dashed, "Suggestion, does not count"), accepted / changed (shows both values and who).
- Form errors inline; submit disabled while pending.

## Tests

Unit: commercial score (lowest = 5, others proportional, incomplete excluded); worked example (94.76 and 80.00); aggregate mean and spread with 1, 2, 3 scorers; weighted score sums to 100 max; missing criterion → incomplete; scenario score budget-weighted with EUR budgets; coordination cost does not change scenario score.
Integration: seeded matrix has exactly one pending suggestion; accepting it with comment counts it and writes audit with suggestion + final; changing it records both values; scenario scores computed for both networks and best mix.
E2E: open Scoring, see the pending suggestion, try to accept without a comment (error), accept with a comment as Ana, see the cell count it and the audit row.

## Verification

```sh
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npm run dev   # walk: Scoring → suggestion → accept/change → Scenarios scores
```

## Definition of done

- Weighted scores and scenario scores visible; the suggestion never counts until a person resolves it.
- Tracker row 05 ticked; PR opened.

## As built

- Scores and suggestions reference the **offer** (`offer_id`), not the agency: an offer is one agency in one tender, so this is the same thing with simpler joins. Unique per offer, criterion and scorer.
- Criteria carry a short description shown in the matrix; the seed adds the five criteria to both tenders (the sample tender's scores stay empty, so its weighted scores read "Incomplete").
- The seed restores the saved suggestion to pending and removes any score made from resolving it (`scores.suggestion_id`), so seed state never contradicts itself. Other visitor scores are left for the demo reset (slice 13).
- Accepting writes the resolver's own score with the suggested value; changing writes the resolver's chosen value. The suggestion row keeps suggested and final value; the audit log has a "Score suggestion" row ("Suggested 4, final 4: <comment>") and a "Score" row with old and new value.
- Beside Commercial terms the matrix shows the D5 flags only (payment terms, notice period, audit rights) with quotes; all other flags stay on the Compliance tab.
- Overall score per offer (overview card, scoring summary) is the budget-weighted average over the offer's own countries. Scenario scores appear on each scenario card; they do not change with the cost scenario because price scores always use the expected scenario, which the cards say.
- `getCostInputs` is now cached per request, since the overview and scenarios pages read it directly and through `getScoring`.

Seeded figures (pinned in `tests/integration/scoring.test.ts`; Ombrevale CZ checked by hand: 40 + 4 + 17.33 + 11 + 13 = 85.33):

| | Overall / scenario score |
|---|---|
| Ombrevale Media Network (alone) | 83.21 |
| Tessaride Collective (alone) | 83.02 |
| Best mix | 82.51 |
| Wrzosmark Media (PL) | 78.33 |
| Oltenvia Media (RO) | 81.33 |
