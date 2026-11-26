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
