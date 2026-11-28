# Slice 12: Negotiation and e-auction log

One slice after PR #16 (owner, D58): the former e-auction log, negotiation rounds and the full clarifications log (formerly DS4). Order of work: after slices 13 and 10. The details below the first section are the original e-auction plan; the negotiation and clarification parts are planned in full before building.

## Scope (owner, after PR #16)

- **Rounds of revised offers:** after the first offers, the buyer opens a negotiation round per agency; a revised offer is a new version of the offer (fields extracted and reviewed as in slices 03 and 09), and the first offer stays as it was. Costs, scores and the memo use the latest reviewed version and say which one.
- **Auction rounds:** as below (a reverse e-auction that ran in an external tool, recorded round by round).
- **Savings against each agency's first offer:** per agency, its first offer's normalised total against its latest (revised or auction) total, in EUR and %, with the formula; beside the existing savings against the tender's baseline (D17).
- **The full clarifications log:** every question to an agency and its answer, by round, with who sent it and when; the workspace's clarifications view (DS2 shell) shows it.
- **Rule: text sent to a bidder never contains another bidder's figures.** Every text the app prepares for one agency (a clarification question, a round invitation, an auction notice) is built only from that agency's own data and the tender's; a check in code refuses to save or show for sending any text that contains another agency's amounts, rates or name, and a test plants such figures to prove it.

## E-auction (original plan)

`/tenders/[id]/auction` records a reverse e-auction that ran in an external tool: lot description, currency, date, participants (agencies), rounds, bids per participant per round, and the final result. No live bidding engine.

Shown: bid matrix (rounds × participants), lowest bid per round, winning final bid, and savings = lowest opening bid − winning final bid, in the auction currency and in EUR (tender FX table, formula shown) and in %. The winner is "lowest final bid"; award still goes through the memo approval (slice 06), and the page says so.

Seed: one auction on a fictional OOH production lot for the seeded tender, three participants, three rounds.

## Dependencies

Slice 02 (audit, FX table).

## Files

Create:
- `src/domain/calc/auction.ts` + tests.
- `src/db/schema/auction.ts`: `auctions`, `auction_participants`, `auction_bids`.
- `src/db/queries/auction.ts`, `src/app/tenders/[id]/auction/page.tsx`, `actions.ts` (`createAuction`, `addParticipant`, `recordRound`, `closeAuction`).
- `seed/data/auction.ts`.

## Schema

```
auctions(id uuid pk, tender_id fk, lot text, currency text, held_on date, status text check in (draft, closed), created_by uuid)
auction_participants(id uuid pk, auction_id fk, agency_id fk, unique(auction_id, agency_id))
auction_bids(id uuid pk, auction_id fk, participant_id fk, round int check ≥ 1, amount numeric(18,2) check > 0,
             unique(participant_id, round))
```

## Function signatures

```ts
auctionSavings(bids: { participantId: string; round: number; amount: Decimal }[]):
  { lowestOpening: Decimal; winningFinal: Decimal; winnerId: string; savingAmount: Decimal; savingPct: Decimal } | null;
```

Opening bids = round 1. Final bids = each participant's last round. Winner = lowest final bid; ties → earliest to reach that amount (lower round), else alphabetical, noted.

## Validation rules

- An auction recorded on a sample tender (D22) shows its savings on the auction page with a "Sample: not counted in reports" note; slice 11's report queries already exclude sample tenders.
- Round n requires round n−1 recorded; a participant's bid in a round may not exceed their previous bid (reverse auction) unless a note is given; amounts > 0, 2 decimals; closing requires at least one round with two participants.
- Closed auctions are read-only; every change audited.

## UI states

- Empty "No auction recorded" with "Record an auction"; draft (editable) and closed (read-only) states; inline errors.

## Tests

Unit: savings with 1 round (zero saving), multiple rounds, tie handling, participant missing later rounds (uses last bid), EUR conversion with formula.
Integration: seeded auction savings exact; recording a higher bid without note rejected.
E2E: open Auction, see the bid matrix and savings in EUR and %.

## Verification

```sh
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
npm run dev   # walk: Auction → record a new auction with 2 rounds → close → savings
```

## Definition of done

- Auction log with savings in EUR and %; award still requires memo approval.
- Tracker row 12 ticked; PR opened.

## As built (PR #20)

**Owner's spec and answers (D61, D62)** replace the plan above where they differ.

**Negotiation** (`/tenders/[id]/negotiation`, the drawer's "Negotiation" section)
- **Rounds per offer:** date, who logged it, the request text (checked, D62) and the reply date.
- **A revised figure** (`negotiation_revisions`) holds the field, the old and new value and the source (document or note). It changes nothing until a person confirms it.
- **Confirming** writes the new value into the offer field as `corrected` with the reason "Revised in round N: <source>", audits the field and the revision, and rebuilds the offer's benchmark records. A revised figure can be logged once the round's reply, or the clarification's answer, is recorded.
- **Savings against the agency's own first offer:** the current field rows, with each revised field set back to the value before its earliest confirmed revision, go through `buildCountryTerms`/`buildGroupFees`/`offerCosts` at the expected scenario. No new maths.
- **Preview:** a pending figure shows "If confirmed: total X, saving Y against the first offer", labelled as changing no total.
- **Tab count:** the Negotiation tab counts rounds awaiting a reply plus figures awaiting confirmation.

**Clarifications** (the workspace's clarifications view, two kinds)
- **A bidder question's answer:** passes the check with no bidder data allowed. It is recorded as sent to every offer in the tender, one recipient row each, dated.
- **A request to one bidder:** passes the check for that bidder and goes to it only. Its reply links to the Negotiation page to log the revised figure.
- **Legal topics:** "Needs Legal review"; only the Legal role records their answer.
- **Asker hidden:** a bidder question's asker is stored but never shown, on the audit page too.
- **A "not stated" field** on the review screen can become a request.
- **The memo:**
  - Its open questions link to their clarification, or to "Ask as a clarification" for not-stated fields. These links are kept outside the hashed memo, so `Memo.openQuestions` and its hash are unchanged.
  - "Figures used" (which round, or which clarification reply, an offer's figures come from) is added to the memo only once a revision is confirmed.

**E-auction** (`/tenders/[id]/auction`)
- **Recording:** an auction, its participants (admitted bidders only), rounds and bids; a closed auction is read-only.
- **Savings:** lowest opening bid − lowest final bid, in the auction currency and in EUR at the tender's rate, and %, each with its formula.
- **Ties:** the participant that reached the final amount first wins the tie, counting from the start of its last unchanged run of bids; otherwise alphabetical, with a note.
- **Seeded example:** on the sample tender DEMO-YYYY-02 (three fictional production companies, names checked by web search): 140,000.00 CZK = 5,600.00 EUR, 5.88%. The word "winner" is not used.

**Other changes**
- **Migration 0020 (applied to dev and test only):** the seven tables.
- **Demo reset:** covers them.
- **Tender switcher:** an inactive sample tender shows only its reference, so the switcher stays on one line and the workspace keeps the four offers on the first screen at 1280 × 900. A second sample had pushed the cost row 4 px below it.
- **Audit page:** names the agency and field for rounds, revised figures and requests.

**Built by three parallel agents** on shared foundations (schema, seed wiring, the bidder-text check), integrated and reviewed. The review found one P1, three P2s and one P3, all fixed before the checks:
- P1: a bidder question's asker was shown.
- P2: a country view's pending count included other countries.
- P2: the drawer saving lacked "expected scenario".
- P2: "Ask as a clarification" appeared on stated fields.
- P3: the auction tie-break started from the wrong round.
