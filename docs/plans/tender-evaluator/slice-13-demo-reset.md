# Slice 13: Demo reset

Status: **mechanism accepted by the owner after PR #5, with changes** (D25): no Vercel Cron in the app; the schedule lives in the deployment notes as one documented request; the reset must be safe while someone uses the demo.

## Scope and user flow

A public demo collects visitors' edits: confirmed and corrected fields, scores, approvals, changed rates, new tenders, uploads, and their audit rows. The reset restores the seeded state exactly:

- deletes every audit row, then re-inserts the seeded audit rows;
- deletes every row a visitor created (rows whose id is not a seed id) in all demo tables: tenders and everything that cascades from them, agencies, offers, documents, fields, flags, review items, checklist items, scores, suggestions, memos and approvals, benchmark records, contracts, auctions;
- restores every seeded row to its seed values and re-anchors seed dates to the reset day (the existing idempotent seed);
- runs in one transaction, so a failed reset changes nothing and nobody ever sees a half-reset demo.

**Safe while the demo is in use.** Readers are never blocked: Postgres keeps serving the pre-reset data to anyone reading during the transaction and the reset data after it commits. The reset sets a short `lock_timeout` (5 s) and retries once, so it never waits long behind a visitor's save; a visitor's save that lands during the reset waits for it, then either applies to the restored data or, if its row no longer exists (a visitor-created tender), fails with the normal "could not be saved" message. The role-switcher cookie keeps working because user ids are seed ids. A page open on a visitor-created tender answers 404 after the reset.

It never runs migrations and never touches the schema.

## Mechanism (accepted)

One reset function, two ways to call it.

1. **Owner command:** `npm run demo:reset`. Targets the branch named by `DB_TARGET` (`dev`, `test`, `production`). For `production` it additionally requires `--confirm production` on the command line and prints the branch name (not the URL) before running. Uses `DATABASE_URL_UNPOOLED` for the chosen branch.
2. **Route for any scheduler:** `GET /api/demo/reset` runs the same reset on the deployment's own database. It:
   - answers **404** unless the request carries `Authorization: Bearer <CRON_SECRET>`;
   - compares the secret in constant time; returns 404 (not 401) for every other request so the route's existence is not advertised;
   - is disabled entirely (404) when `CRON_SECRET` is not set, which is the default locally;
   - logs only "demo reset done" with row counts.

   `CRON_SECRET` is the only new variable, listed by name in `.env.example`.

**Schedule: not part of the app.** Hosting is not decided. The deployment notes (project README, slice 14) document one request that any scheduler can send, for example nightly:

```sh
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<demo host>/api/demo/reset
```

A Vercel Cron config (`vercel.json`) is added only in the deployment step, and only if the owner deploys on Vercel.

Alternatives considered and not taken: owner command only (the public demo drifts); Neon branch restore (needs a Neon API key in the deployment); GitHub Actions schedule (no CI in this repo).

## Production database (D26)

Migrations and the seed have only been applied to `dev` and `test`. `production` gets them once, by the owner or with the owner's explicit OK, as part of deploying. This slice does not run anything against `production` by itself; the first production reset runs only after that. The seed already refuses production without `--confirm production` and checks the Neon branch before writing (PR #13); the deployment step gives migrations the same two-part guard (D55), and `demo:reset` uses it too.

## Dependencies

Slices 01–12 (it must know every table they add). No hosting dependency.

## Files (after OK)

- `seed/reset.ts`: `resetDemo(directUrl, now): Promise<ResetSummary>`; `seed/reset-cli.ts` (`npm run demo:reset`).
- `seed/ids.ts`: export the set of seed ids per table (already deterministic).
- `src/app/api/demo/reset/route.ts` (no `vercel.json` in this slice).
- `.env.example`: `CRON_SECRET`.

## Tests

Integration (test branch): make visitor edits (confirm a field, change an FX rate, add an audit row, create a tender, set a Legal review status), reset, and compare every table with a fresh seed (row counts and a checksum of seeded columns); the reset is idempotent; a failure mid-reset leaves the data unchanged; a read running while the reset transaction is open returns the complete pre-reset data, and a read after it returns the seeded data.
Route (test): 404 without the `Authorization` header, 404 with a wrong secret, 404 when `CRON_SECRET` is unset (even with a matching header), 200 with the right secret.

## Definition of done

- Owner OK on the mechanism recorded in the decisions table (done: D25).
- Reset restores the seeded state on `test`; the route cannot be triggered without the secret.
- Tracker row 13 ticked; PR opened.
