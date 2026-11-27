# Slice 04: Contract and compliance flags

## Scope and user flow

Flags appear on the offer comparison (demo step 2) and on `/tenders/[id]/compliance`. Each flag shows its type, the offer and country, and its source quote with location, or "not stated" when the flag comes from a missing item.

Flag rules (computed from confirmed or pending fields; recomputed whenever a field changes):

| Flag | Raised when |
|---|---|
| `retained_rebate` | `rebate_pass_back.policy` is `retained` |
| `undisclosed_rebate` | policy `undisclosed`, or `rebate_pass_back` not stated (slice 03 dropped the separate `rebate_policy` field) |
| `missing_audit_rights` | tender requires audit rights and `audit_rights` is false or not stated |
| `auto_renewal` | `termination.autoRenewal` is true |
| `notice_too_long` | `termination.noticeDays` > tender `max_notice_days` |
| `unclear_ip_ownership` | `ip_ownership.creative` or `.data` is `unclear` or not stated |
| `payment_terms_worse` | `payment_days` < tender `requested_payment_days` |
| `payment_terms_not_stated` | `payment_days` not stated (listed as an open question, not as a breach) |

Legal and Compliance workflow:
- `/compliance/checklists`: an editable checklist per country for gambling advertising and sponsorship, maintained by users with role `legal`. Seeded with clearly marked placeholder items ("Placeholder: confirm current rules on …"). No real legal rules.
- Per tender and offer, each flag and each applicable checklist item can be marked "Needs Legal review" or "Reviewed by Legal" with a note. The app never states whether something is legal.

Seeded result: Ombrevale: retained rebate, auto-renewal. Tessaride: notice too long (120 > 90), payment terms not stated. Wrzosmark: unclear IP ownership, missing audit rights. Oltenvia: payment terms worse (30 < 60).

**Open question Q1 (from slice 09, D28), waiting for the owner:** slice 09 adds an LLM step that also returns contract flags with quotes. Proposed: the rules above stay the source for these flags (recomputed from fields); LLM flags become pending suggestions shown beside them, and a flag only the LLM raised needs a person to confirm it. Build this slice so a flag records its origin (`rule` or `llm`) if the owner agrees.

## Dependencies

Slice 03 (fields with quotes).

## Files

Create:
- `src/domain/flags.ts`: `computeFlags(fields: OfferFieldView[], terms: RequestedTerms): Flag[]` (pure).
- `src/domain/flags.test.ts`.
- `src/db/schema/compliance.ts`: `offer_flags`, `checklist_items`, `review_items`.
- `src/db/queries/compliance.ts`, `src/app/tenders/[id]/compliance/page.tsx`, `actions.ts` (`setReviewStatus`).
- `src/app/compliance/checklists/page.tsx`, `actions.ts` (`addChecklistItem`, `editChecklistItem`, `archiveChecklistItem`).
- `src/components/flag-badge.tsx`.
- `seed/data/checklists.ts` (placeholder items, 2–3 per country and topic).

Modify: `src/app/tenders/[id]/offers/*` (flags beside fields), field confirm/correct actions (recompute flags in the same transaction), `seed/run.ts`.

## Schema

```
offer_flags(id uuid pk, offer_id fk, country_code text null, type text, source_field_id uuid fk offer_fields null,
            source_quote text null, source_location text null, computed_at timestamptz, unique(offer_id, country_code, type))
checklist_items(id uuid pk, country_code text, topic text check in (gambling_advertising, sponsorship), text text,
                is_placeholder bool, archived bool default false, updated_by uuid fk users, updated_at timestamptz)
review_items(id uuid pk, tender_id fk, offer_id fk, subject_type text check in (flag, checklist_item), subject_id uuid,
             status text check in (needs_legal_review, reviewed_by_legal), note text null, updated_by uuid, updated_at timestamptz,
             unique(offer_id, subject_type, subject_id))
```

## Function signatures

```ts
type Flag = { type: FlagType; offerId: string; countryCode: string | null; sourceFieldId: string | null; quote: string | null; location: string | null };
computeFlags(fields: OfferFieldView[], terms: { requestedPaymentDays: number; maxNoticeDays: number; auditRightsRequired: boolean }): Flag[];
setReviewStatus(input: { offerId: string; subjectType: "flag" | "checklist_item"; subjectId: string; status: ReviewStatus; note?: string }): Promise<ActionResult>;
```

## Validation rules

- Only users with role `legal` can set "Reviewed by Legal" or edit checklists; others see the controls disabled with the reason. This is a demo convenience, not access control (stated beside the controls).
- Any user may mark "Needs Legal review".
- Checklist item text 5–300 chars; placeholders keep the "Placeholder:" prefix.
- Every change audited.
- Copy never uses "legal", "illegal", "compliant" or "non-compliant" as a verdict; a unit test greps the UI strings file.

## UI states

- Compliance page: grouped by offer; each flag with quote, location, review status; empty "No flags for this offer".
- Checklists: per country tabs; archived items hidden behind a toggle; empty state with "Add item".
- Field review screen (slice 03): flagged fields show the flag pill next to the status pill, and **Needs Legal review** is an action there, so the buyer can send a clause to Legal without leaving the review flow. Laura (role `legal`) sees the same screen filtered to "needs Legal review".

## Tests

Unit: one test per flag rule including boundary values (notice = max is not flagged; payment = requested is not flagged); not-stated variants; no flag on confirmed `passed_back` rebate.
Integration: seeded tender yields exactly the seeded flag set above; correcting Tessaride notice to 90 days removes `notice_too_long` and writes audit; a non-legal user cannot set "Reviewed by Legal".
E2E: Ombrevale retained-rebate flag visible on comparison with its quote; mark it "Needs Legal review" as Petra; switch to Laura and mark "Reviewed by Legal".

## Verification

```sh
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npm run dev   # walk: Offers flags → Compliance → checklists as Laura
```

## Definition of done

- Seeded flags match the table; each shows its quote or "not stated".
- Checklists editable by the Legal user, every change audited, placeholders clearly labelled.
- Tracker row 04 ticked; PR opened.
