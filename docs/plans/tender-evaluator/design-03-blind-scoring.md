# DS3: Blind scoring and score locking

Owner's decisions D53 and D54 (after PR #10), restated in the owner's brief after PR #22.

## Rules

- **Blind mode** is per tender, set by procurement and audited.
- **While blind mode is on and the quality scores are open**, users who score quality criteria see the bidders as "Bidder A" to "Bidder D" on every tender page: Offers, Costs, Compliance, Negotiation, Memo and the audit log included. They get no link to offer documents.
- **Procurement and Legal** keep seeing names, with a banner saying scorers are blinded and that a bidder offering for a single country may be identifiable.
- **Locking:** procurement locks the quality scores (audited), and a lock blocks score changes. Unlocking needs a reason and is audited.
- **Proposals:** a procurement proposal can only be saved while scores are locked.
- **Names return** to scorers once the scores are locked.

## As built

**Who is blinded.** The roles that score quality criteria and are neither procurement nor Legal: marketing, media and brand/CRM (`BLINDED_ROLES` in `src/domain/blinding.ts`). The app lets every role but Legal score any hand-scored criterion. It has no separate "quality scorer" role, so the role decides.

**Labels.** "Bidder A", "Bidder B"… follow the day each offer arrived, then the offer id, never the name, so the order says nothing about who is who. They are the same on every page.

**How names are hidden.** Names live in fields and in stored text: audit notes, saved option labels ("X alone"), quotes from the offers, model reasoning, benchmark source labels. A field-by-field substitution would leak, so the blinder rewrites strings:
- each agency's full name, then every distinctive word of it, as whole words in any case;
- generic words such as "Media" and "Network" are left alone.

`blinder.deep` applies it to a page's data (plain objects, arrays and Maps; `Decimal` and `Date` untouched) once, right after the data is fetched and before anything is rendered or sent to the browser.

- **Tender pages:** `getBlinding(tenderId)`.
- **Pages listing several tenders:** `getBlindersByTender()`. These are the audit log, the dashboard and reports with their XLSX export (one `blindReport`), benchmarks, and agencies. On the agencies page a blinded viewer does not learn who bid on a blind tender.
- **Mutations** never read through the blinder: a blinded memo saved as an approval would break its hash.

**No offer documents.** The offer review page never sends a blinded viewer the document's text or file name: it shows "The offer document is hidden during blind scoring." Quotes beside fields stay, blinded. A blinded viewer cannot add offers ("Offers are added by procurement while blind scoring is on."): otherwise the refusal of a duplicate offer would show which agency had bid.

**Locking.**
- **State:** `tenders.scores_locked_at` and `scores_locked_by` (migration 0022, with `blind_mode`). A check keeps both set or both empty.
- **Blocking:** `writeScore`, the single score write path, refuses while locked. So do settling a suggestion and the live "Suggest score", which checks before the model call and again where it saves.
- **Unlocking:** needs 10 to 1000 characters, kept as the audit note.
- **Proposals:** `proposeOption` refuses unless locked. The Memo tab links to the Scoring tab to lock.

**Where.** The Scoring tab has the controls: each state with its consequence, procurement's buttons, and an inline unlock form with its reason. The tender layout shows the banner.

**Seed.**
- The main tender starts with blind mode off and scores open, so the demo path is unchanged until procurement locks.
- The completed tender (D65) is locked by Petra before her proposal, through the same mutation.
- The demo path and the four-eyes test lock on the Scoring tab before proposing.

**Tests.**
- **Unit:** the blinder.
- **Integration:** blind mode and locking through the mutations: roles, audit, blocked score changes and suggestions, proposal only while locked, unlock with a reason.
- **e2e `blind-scoring.spec`:**
  - as a media scorer it reads the raw HTML of every page of a blind tender, which carries the RSC payload, titles, links and attributes;
  - it reads the group pages and the XLSX export, and finds no agency name;
  - the same checks find the names for procurement, so they can fail;
  - Legal keeps names, and locking returns them.

**Not covered.**
- Contracts carry a free-text supplier and no tender link, so they cannot be blinded. They exist after an award, normally after the lock.
- A tender title or brief that procurement types with an agency's name is shown as typed.

## Follow-up (owner, after PR #23; D67)

**Who scores while blind.** While blind mode is on and scores are open, someone who sees the names (procurement, Legal) cannot add or change a score on a quality criterion, typed or settled from a suggestion, nor ask for a live suggestion on one. Procurement still scores commercial criteria. `requireMayScore` checks it in the score's transaction, after the lock. On the Scoring tab the control is a disabled button described by the reason.

**Scored before blinding.** While blind mode is on, the Scoring tab lists the quality scores given by someone who sees the names. They cannot give one while blind, so every row was given before blind mode was switched on.

**Criteria and weights.** The lock freezes them. `updateTender` refuses a criteria change (added, removed, reordered or edited) while locked, as a form error. The rest of the setup still saves. The Setup tab shows the criteria read-only, says why and links to unlock; unlocking with its reason reopens them.

**Keyboard.** All controls are reachable and operable by keyboard, with a 2 px focus outline. A busy control is `aria-disabled`, not `disabled`, so it keeps focus. When a lock or unlock replaces the control, focus goes to its replacement: the reason field after locking, "Lock scores" after unlocking.

**New tender rates.** `getNewTenderDefaults` suggests each currency's rate from the latest real tender that has it. It used to take one tender, and the seeded tenders' shared creation time made that choice unstable. When the euro-only completed tender won, the CZK rate was empty.
