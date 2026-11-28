# Slice 08: Tender setup and draft brief

## Scope and user flow

`/tenders/new` and `/tenders/[id]/setup`: the buyer creates or edits a tender:
- Type (RFQ, RFP, agency pitch brief); category (media buying, creative, production, sponsorship, CRM tooling).
- Countries in scope (of the seven). Per country: expected annual net media budget in local currency, split by channel (%).
- Contract length (months); requested terms: payment days, maximum notice period (days), audit rights required.
- Savings baseline (EUR) and its label.
- FX table: one row per currency in scope (rate per EUR, date, source label), prefilled from the latest tender's rates as a suggestion the buyer must save.
- Weighted criteria summing to 100, each commercial or quality, exactly one "Price" criterion (formula), others hand-scored.

On save, the app takes the reference CPM snapshot (D3) from benchmark records dated before the tender's creation; country/channel pairs with fewer than 3 records show "insufficient benchmark: enter a reference CPM" and the cost page treats them as incomplete until entered.

`/tenders/[id]/brief`: "Generate draft" builds an RFP or pitch brief from a fixed template (D9) using the inputs above (scope, budgets per country with currency, channel splits, requested terms, criteria and weights, submission instructions, required offer structure that mirrors the extraction fields so offers come back comparable). The buyer edits the draft in a textarea (markdown) and saves; regenerating asks for confirmation before overwriting edits. Download as `.md` and print stylesheet.

Existing tenders with offers: changing countries, budgets or splits is allowed and audited, and the costs page recalculates; removing a country that has offer fields asks for confirmation.

## Dependencies

Slice 02 (audit, FX editing), slice 05 (criteria table).

## Files

Create:
- `src/domain/tender-input.ts`: zod schema `TenderInput` and `validateTenderInput` (pure).
- `src/domain/brief-template.ts`: `renderBrief(tender: TenderInput, kind: "rfp" | "rfq" | "pitch_brief"): string` (pure).
- `src/domain/tender-input.test.ts`, `src/domain/brief-template.test.ts`.
- `src/db/queries/tender-setup.ts`: `createTender`, `updateTender`, `snapshotReferenceCpms(tx, tenderId)`.
- `src/app/tenders/new/page.tsx`, `src/app/tenders/[id]/setup/page.tsx`, `actions.ts`.
- `src/app/tenders/[id]/brief/page.tsx`, `actions.ts` (`generateBrief`, `saveBrief`).
- `src/components/tender-form/*` (country rows, split inputs with live sum, criteria editor with live sum).

## Schema

```
tenders: add brief_markdown text null, brief_generated_at timestamptz null, brief_edited bool default false
```

## Function signatures

```ts
validateTenderInput(input: unknown): { ok: true; value: TenderInput } | { ok: false; errors: Record<string, string> };
renderBrief(t: TenderInput, kind: TenderType): string;
snapshotReferenceCpms(tx, tenderId: string): Promise<{ filled: number; insufficient: { country: string; channel: Channel }[] }>;
```

## Validation rules

- New tenders are created with `is_sample = false`; the flag is not editable in the setup form (D22). Only the seed sets it.
- At least one country; budget > 0 per country in its currency; splits per country sum to exactly 100 (2 decimals).
- Contract months 1–60; payment days 0–180; notice days 0–365.
- Criteria weights integers summing to 100; exactly one price criterion with kind commercial; names unique.
- FX: a rate for each non-EUR currency in scope; > 0.
- Savings baseline ≥ 0 with label 3–120 chars.
- All saves audited field by field.

## UI states

- Live sums for splits and weights (client), with server validation as the source of truth; errors next to the field.
- Brief: empty state "No draft yet: Generate draft"; overwrite confirmation; saved indicator.

## Tests

Unit: validation (splits ≠ 100, weights ≠ 100, two price criteria, missing FX); `renderBrief` contains every country with its currency and budget, all criteria with weights, and the requested terms; RFQ vs pitch brief sections differ.
Integration: create a tender with three countries → reference CPM snapshot filled, insufficient pairs listed; editing a budget writes audit and changes costs.
E2E: create a small RFQ (CZ, SK), generate the brief, edit and save it, see it on reload.

## Verification

```sh
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npm run dev   # walk: New tender → setup → brief generate/edit/save → costs page shows reference plan
```

## Definition of done

- A new tender can be created and briefed end to end without an API key.
- Tracker row 08 ticked; PR opened.

## As built

- **Validation** (`src/domain/tender-input.ts`): plain parse functions with field-keyed messages, like the other forms (`src/domain/edit-rules.ts`), instead of a zod schema; the rules are the ones above, plus a reference in the form `DEMO-YYYY-NN` (D49), unique across tenders, and a criteria date no later than today. `readTenderForm` reads no sample flag at all, so no submission can make a sample tender.
- **Creation** (`src/db/mutations/tender-setup.ts`): one transaction writes the tender (status `open`, `is_sample = false`), countries and splits, rates (EUR always 1), the reference CPM snapshot and the criteria with the chosen fixed date, plus one audit row. A taken reference comes back as a field error.
- **Reference CPM snapshot** (`src/domain/reference-cpm.ts`): one rule for the seed and the form: latest-year median in the country's currency, records dated before the creation day, sample tenders never counted; fewer than 3 records leaves the pair without a reference CPM, listed after creation and on Costs ("Insufficient benchmark (n = …): enter a reference CPM"). The seeded pairs all have at least 3 records, so the seeded snapshots are unchanged.
- **Editing** (`/tenders/[id]/setup`): every change audited field by field (tender, country, channel split, rate, criterion). Every refusal is decided before the first write: a taken reference; removing a country with offer fields without the confirmation box; removing a criterion people have scored. When criteria change, their fixed date becomes today (audited), so D50's warning stays honest; the date is set by hand only when creating. Budget, split and rate changes rebuild the tender's benchmark records (D39).
- **Brief** (`/tenders/[id]/brief`): generate from the fixed template (`src/domain/brief-template.ts`, D9), edit as markdown, save, download as `.md`, print (the saved text without the editor). Regenerating a draft the buyer edited needs the "replace my edits" box. Generating and saving are audited; long values are shortened on the audit page only.
- **Navigation**: "+ New tender" in the tender switcher, Brief and Setup tabs. A tender without offers says "No offers yet" on the workspace instead of "Incomplete".
- **Tests**: unit (validation, brief, snapshot); integration (`tests/integration/tender-setup.test.ts`: creation from a submitted form with a sample flag slipped in, snapshot, taken reference, audited budget and criteria edits, removal confirmation, scored criterion kept); e2e (`tests/e2e/tender-setup.spec.ts`). The test reset now also removes tenders and offers created through the app.
