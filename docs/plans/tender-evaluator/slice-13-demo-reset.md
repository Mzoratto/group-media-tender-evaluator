# Slice 13: Demo reset

Status: **mechanism proposed, waiting for the owner's OK** (D25). Nothing in this slice is built before that.

## Scope and user flow

A public demo collects visitors' edits: confirmed and corrected fields, scores, approvals, changed rates, new tenders, uploads, and their audit rows. The reset restores the seeded state exactly:

- deletes every audit row, then re-inserts the seeded audit rows;
- deletes every row a visitor created (rows whose id is not a seed id) in all demo tables: tenders and everything that cascades from them, agencies, offers, documents, fields, flags, review items, checklist items, scores, suggestions, memos and approvals, benchmark records, contracts, auctions;
- restores every seeded row to its seed values and re-anchors seed dates to the reset day (the existing idempotent seed);
- runs in one transaction, so a failed reset changes nothing.

It never runs migrations and never touches the schema.

## Proposed mechanism

One reset function, two ways to call it.

1. **Owner command (no endpoint at all):** `npm run demo:reset`. Targets the branch named by `DB_TARGET` (`dev`, `test`, `production`). For `production` it additionally requires `--confirm production` on the command line and prints the branch name (not the URL) before running. Uses `DATABASE_URL_UNPOOLED` for the chosen branch.
2. **Scheduled reset on the deployed demo:** a Vercel Cron Job (`vercel.json`, daily at 03:00 UTC) calls `GET /api/demo/reset`. The route:
   - answers **404** unless the request carries `Authorization: Bearer <CRON_SECRET>`. Vercel sends that header itself for cron invocations, and the owner can also press "Run" on the cron job in the Vercel dashboard;
   - compares the secret in constant time; returns 404 (not 401) for every other request so the route's existence is not advertised;
   - is disabled entirely (404) when `CRON_SECRET` is not set, which is the default locally;
   - logs only "demo reset done" with row counts.

   `CRON_SECRET` is a new variable, set only in the Vercel project, listed by name in `.env.example`.

Alternatives considered:
- **Owner command only.** Simplest and nothing exposed, but the public demo drifts until the owner remembers to run it.
- **Neon branch restore** from a `demo-baseline` branch (`neon branches restore`). Exact, but needs a Neon API key inside the deployment, and the owner asked for no new API keys.
- **GitHub Actions schedule.** Excluded: no CI in this repo.

## Production database (D26)

Migrations and the seed have only been applied to `dev` and `test`. `production` gets them once, by the owner or with the owner's explicit OK, as part of deploying. This slice does not run anything against `production` by itself; the first production reset runs only after that.

## Dependencies

Slices 01–12 (it must know every table they add). Deployment target confirmed by the owner (the plan's non-goals currently exclude deployment; the cron part assumes Vercel).

## Files (after OK)

- `seed/reset.ts`: `resetDemo(directUrl, now): Promise<ResetSummary>`; `seed/reset-cli.ts` (`npm run demo:reset`).
- `seed/ids.ts`: export the set of seed ids per table (already deterministic).
- `src/app/api/demo/reset/route.ts`, `vercel.json` (cron).
- `.env.example`: `CRON_SECRET`.

## Tests

Integration (test branch): make visitor edits (confirm a field, change an FX rate, add an audit row, create a tender), reset, and compare every table with a fresh seed (row counts and a checksum of seeded columns); the reset is idempotent; a failure mid-reset leaves the data unchanged.
Unit: the route returns 404 without the header, with a wrong secret, and when `CRON_SECRET` is unset.

## Definition of done

- Owner OK on the mechanism recorded in the decisions table.
- Reset restores the seeded state on `test`; the route cannot be triggered without the secret.
- Tracker row 13 ticked; PR opened.
