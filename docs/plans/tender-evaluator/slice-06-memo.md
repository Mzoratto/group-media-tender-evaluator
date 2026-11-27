# Slice 06: Recommendation memo with named approval

## Scope and user flow

Demo step 6. `/tenders/[id]/memo` is a one-page recommendation memo, printable to PDF via a print stylesheet:
- Header: tender, date, prepared by (current user), status badge: **Not approved** / **Approved by <name> on <date>** / **Approved version out of date**.
- Ranking: award scenarios (each network alone, best mix) with group total EUR (expected scenario, with low/high range) and scenario score.
- Reasons: generated from data (cheapest per country, score drivers, saving vs cheapest network and vs the tender's named savings baseline), plus a free-text "Buyer's narrative" field.
- Risks: open flags with their quotes and Legal review status.
- Open questions for agencies: every "not stated" field, every tier mode chosen by the buyer because the offer did not state it (D7), every unverified field still unresolved.
- Recommendation: the scenario the buyer proposes (select), never pre-chosen by the app.
- Approval: only Martin Krejčí or Ana Popescu (D11) can approve, by name, with an optional note. Approval stores a snapshot and an input hash. If any input changes later (field, score, FX, scenario %, coordination cost, flag review), the badge becomes "Approved version out of date" and the approved snapshot stays viewable.

No agency is "awarded" anywhere in the app without this approval; until then wording is "proposed".

## Dependencies

Slice 05 (scores), slice 04 (flags), slice 02 (scenarios).

## Files

Create:
- `src/domain/memo.ts`: `buildMemo(inputs: MemoInputs): Memo` (pure) and `memoInputHash(inputs): string` (sha256 of canonical JSON).
- `src/domain/memo.test.ts`.
- `src/db/schema/memo.ts`: `memos`, `memo_approvals`.
- `src/db/queries/memo.ts`: `getMemoInputs(tenderId)`.
- `src/app/tenders/[id]/memo/page.tsx`, `actions.ts` (`saveNarrative`, `setProposedScenario`, `approveMemo`).
- `src/app/print.css` (A4, one page, hides nav and buttons; demo label stays).

Modify: tender status shown in header (`recommended` → `approved`), tender overview link.

## Schema

```
memos(tender_id pk fk, narrative text default '', proposed_scenario text null /* "best_mix" | "network:<agencyId>" */, updated_by uuid, updated_at)
memo_approvals(id uuid pk, tender_id fk, approved_by uuid fk users, approved_at timestamptz, note text null,
               input_hash text, snapshot jsonb)
```

## Function signatures

```ts
buildMemo(inputs: MemoInputs): {
  ranking: { scenario: string; totalEur: Decimal | null; lowEur: Decimal | null; highEur: Decimal | null; score: Decimal | null }[];
  reasons: string[]; risks: MemoRisk[]; openQuestions: MemoQuestion[]; savingVsBaselineEur: Decimal | null;
};
memoInputHash(inputs: MemoInputs): string;
approveMemo(input: { tenderId: string; note?: string }): Promise<ActionResult>;
```

## Validation rules

- Approve requires: current user `can_approve`; a proposed scenario set; proposed scenario complete (no incomplete totals); no pending LLM suggestion. Otherwise the button is disabled with the list of blockers.
- Narrative ≤ 3000 chars; changes audited.
- Approval is append-only; a new approval after inputs change creates a new row.

## UI states

- Not approved (amber), approved (green, name and date), out of date (red, link to the approved snapshot and a diff summary of changed inputs). Copy for the out-of-date state: "Inputs changed after approval. The approved version is kept below; this version needs a new approval."
- Approval panel (D23): stays visible but locked while blockers exist, and says exactly why: "Approval opens when every blocker is cleared. 2 open: 1 pending suggestion, 1 incomplete country in the proposed scenario." The approver is the current named user (role switcher), never a typed-in name.
- Print: fits one A4 page at the seeded data size; long lists truncated with "+N more (see app)".

## Tests

Unit: `buildMemo` on fixture inputs (ranking order by score, open questions include not-stated payment terms and a buyer-chosen tier mode, risks include retained rebate); `memoInputHash` stable under key order and changes on any input change.
Integration: a non-approver cannot approve; approver approves → status approved with name; changing coordination cost afterwards → out of date; audit rows for narrative, proposal and approval.
E2E: memo shows "Not approved"; switch to Martin Krejčí, set proposed scenario, approve; badge shows his name; print media emulation renders one page (`page.emulateMedia({ media: "print" })` and check height).

## Verification

```sh
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npm run dev   # walk: Memo as Petra (cannot approve) → Martin approves → change a score → "out of date"; browser print preview
```

## Definition of done

- Memo is one printable page, shows ranking, reasons, risks, open questions and approval status.
- Approval is named, audited and invalidated by later input changes.
- Tracker row 06 ticked; PR opened.

## As built (owner's changes after PR #6, D32, D33)

- **Nothing is proposed or ranked by the app.** No "proposed scenario" select and no buyer's narrative: the memo lists the options in neutral order (each network alone, then the best mix) and the approver names the option at approval, with a required reason (10–1000 characters). Blockers: not an approver, the option incomplete, a pending score suggestion.
- **Score near-ties (D32).** When the options are within the tender's score tolerance (default 1.00 point) the memo says so ("All three options are effectively equal on score: they are within 0.71 points of each other … The decision rests on the trade-off below.") and shows no ranking.
- **Trade-off in numbers:** cost against the lowest-cost option in EUR and %, agencies to manage, the two quality criteria where the options differ most (budget-weighted means), and open flags per option (terms to negotiate, open questions, waiting for Legal).
- **Price-weight sensitivity:** `priceWeightSensitivity` (`src/domain/calc/sensitivity.ts`) finds the price weight at which the leading option changes, with the other weights scaled proportionally; each option's score is linear in the price weight (`S(w) = w/100 × priceOnly + (1 − w/100) × qualityOnly`). Seeded result: Ombrevale alone ranks first at a price weight of 47.0% or less, the best mix at 47.0% or more (current 40%). If no weight changes the leader, the memo says so.
- **Formula effect:** "with the current price weight of 40%, a 5% cost difference is worth about 1.9 points" (`pointsForCostGap`).
- **Approval:** append-only `memo_approvals` (migration 0008) with option, approver, reason, the memo's hash and the memo itself as snapshot. The memo is plain JSON (decimal strings), so the hash covers everything it shows; any change (score, cost, flag review, tolerance) makes the approval "out of date" and the approved version stays viewable. The tender's status field is not changed by an approval; the memo badge carries the state.
- **Print:** Tailwind `print:` variants hide the app chrome; A4 with 12 mm margins; lists print at most five items with "+N more (see app)". The e2e test checks the printed height fits one page (≤ 1032 px at 703 px width) after approval.
- Approvals are visitor data the seed does not restore; the test-branch setup deletes them before each run, and the demo reset (slice 13) will.

### Changed after PR #7 (D34–D36, delivered in the slice 07 PR)

- **Procurement proposal (D34)** replaces "no buyer's proposed option": a separate, visibly person-entered section above the computed evidence. Append-only `memo_proposals` (migration 0009), entered only by the procurement role, with reasons (10–3000 characters), audited (entity "memo", field "proposal"). It is part of the memo and its hash, so changing it after approval makes the approval out of date. The approver may approve a different option; the approval line then adds "The procurement proposal was …". On paper the reasons are clamped to two lines.
- **Cost percentages (D35):** the memo's trade-off now states each option against the cheapest single network, e.g. "Best mix (4 agencies): 9,807,228.82 EUR, 518,662.86 EUR (5.02%) below the cheapest single network." (was 5.29% of the best mix's own total).
- **Tender status (D36)** follows the approval: "Award approved: <option>" on the tender list and header; the stored stage stops at `evaluation` (migration 0010).
- To keep one A4 page with the proposal, print hides the tender header (the memo's own header line carries the tender name) and the intro sentence. It also hid the agency-count lines; that was reverted after PR #8 (below).

### Changed after PR #8 (D38, fix/approval-and-benchmarks)

- **Four eyes (D38):** `approvalBlockers` refuses the user who made the current proposal (`proposedById`, now part of the memo); `approveMemo` enforces it. If Martin proposes, the panel says "Martin Krejčí made the procurement proposal, so another approver must approve (four-eyes rule): Ana Popescu." The approval line adds "Proposed by X, approved by Y."
- **Print:** the memo header line carries the tender name, the date and "Demo with fictional data"; the agency lines per option are printed again. To stay on one A4 page the proposal's reasons are cut at 280 characters on paper with "… (full reasons in the app)" (the app shows them in full), and print spacing is tighter (gaps 12 → 8 px, 10 → 6 px). Both e2e tests check the printed page: the demo path with short reasons, the four-eyes test with about 1,100 characters.
