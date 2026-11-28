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
