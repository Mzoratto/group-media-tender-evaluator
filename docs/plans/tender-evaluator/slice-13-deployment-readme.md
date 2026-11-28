# Slice 13: Deployment, demo reset and project README

Status: **built (PR #18)**, after the owner's answers (D59). This slice merges the former slice 13 (demo reset, mechanism accepted as D25), the guarded production path (D26, D55) and the former slice 14 (project README). See "As built" at the end for what differs from this plan.

## Scope

1. **Demo reset** (mechanism accepted, D25; unchanged below).
2. **Guarded production migrations** (D55): migrations reach `production` only with an explicit confirmation and after the Neon branch check, like the seed (D26 as enforced after PR #12).
3. **Production seed and first deployment**: migrations 0001–0017 and the seed on `production`, once, with the owner's OK; the deployment itself on the owner's chosen host.
4. **Deployment notes**: what a deployment needs, step by step, in the README.
5. **Project README**: how to run, the demo path, the module → job duty table, the extraction check results, known limitations.

Later slices (10, 12, 11, DS3) add tables: each adds them to the reset and its test, and the README's module table gets their row.

## 1. Demo reset (D25)

A public demo collects visitors' edits: confirmed and corrected fields, scores, approvals, changed rates, new tenders, uploads, briefs, flag-suggestion decisions, LLM usage rows, and their audit rows. The reset restores the seeded state exactly:

- deletes every audit row, then re-inserts the seeded audit rows;
- deletes every row a visitor created (rows whose id is not a seed id) in every demo table: tenders and everything that cascades from them (countries, splits, rates, reference CPMs, criteria, scores, suggestions, flag suggestions, LLM calls, memos and approvals), agencies, offers, documents, fields, review items, checklist items, benchmark records;
- restores every seeded row to its seed values and re-anchors seed dates to the reset day (the existing idempotent seed);
- runs in one transaction: a failed reset changes nothing, and nobody sees a half-reset demo.

**Safe while the demo is in use.** Readers are never blocked: Postgres serves the pre-reset data during the transaction and the reset data after it commits. The reset sets `lock_timeout` 5 s and retries once. A visitor's save that lands during the reset waits for it, then applies to the restored data or, if its row no longer exists, fails with the normal "could not be saved" message. The role-switcher cookie keeps working (user ids are seed ids). A page open on a visitor-created tender answers 404 after the reset.

It never runs migrations and never touches the schema.

**One reset function, two ways to call it:**

1. `npm run demo:reset`: the branch named by `DB_TARGET` (`dev`, `test`, `production`). For `production` it also requires `--confirm production`, checks `neon.branch_id` before writing, and prints the branch name (never the URL).
2. `GET /api/demo/reset` on the deployment's own database: 404 unless `Authorization: Bearer <CRON_SECRET>` matches (constant-time); 404 for every other request, so the route is not advertised; 404 when `CRON_SECRET` is unset (the default locally); logs only "demo reset done" with row counts. `CRON_SECRET` is listed by name in `.env.example`.

**Schedule:** one documented request any scheduler can send (nightly by default), in the deployment notes. A host-specific schedule (for example `vercel.json` cron) only if the owner's host is chosen and supports it.

## 2. Guarded production migrations (D55)

- `npm run db:migrate:production -- --confirm production`: runs drizzle's migrator (not `drizzle-kit`, so the guard runs first) with `PRODUCTION_DATABASE_URL_UNPOOLED`; refuses without the flag; reads `neon.branch_id` and refuses unless it is the production branch (`src/db/branches.ts`); prints the branch name and the migrations it will apply, then applies them in one transaction.
- `drizzle.config.ts` keeps knowing only `dev` and `test`; `npm run db:migrate` cannot reach production by mistake.
- Tests (integration, test branch): refuses without `--confirm production`; refuses when the URL is the test branch's; no network to production in any test.

## 3. Production seed and first deployment

Run by the owner, or by me with the owner's explicit OK, in this order:

1. `npm run db:migrate:production -- --confirm production` (0001–0017 today; later slices add theirs).
2. `DB_TARGET=production npm run db:seed -- --confirm production` (already guarded, PR #13).
3. Deploy the app to the chosen host with the environment below; check the demo path on the public URL; send one reset request with the secret and check it answers 200 and the demo is unchanged.

Environment on the host (names only): `DATABASE_URL`, `DATABASE_URL_UNPOOLED` (the production branch's pooled and direct URLs), `CRON_SECRET`. Live mode stays off unless the owner decides otherwise (`ENABLE_LIVE_LLM`, `ANTHROPIC_API_KEY`, `LLM_MODEL`); the in-memory limit of 10 calls per hour per process (D28) is the only spending cap today.

## 4. Deployment notes (README section)

Host, build command, Node version, environment variables by name, the two production commands above, the reset request and its schedule, how to roll back (redeploy the previous build; the database is restored by the reset, not by migrations), and what never to do (run `db:migrate` against production; put the key in a public deployment without the live-mode decision).

## 5. Project README

1. What it is: one paragraph; "Demo with fictional data"; independent, no real companies, agencies, brands or people.
2. How to run: Node 24, npm, a Neon project with branches `production`, `dev`, `test`; `.env.local` variables by name (from `.env.example`); `npm run db:migrate`, `npm run db:seed`, `npm run dev`; tests (`npm test`, `npm run test:e2e`, `PLAYWRIGHT_BROWSERS_PATH=0`).
3. Modes: offline (saved extractions, labelled) and live (`ENABLE_LIVE_LLM`, key, `LLM_MODEL`; `LLM_MODEL_FLAGS` optional); live off by default so a public deployment cannot spend the key.
4. The demo path, step by step with page URLs.
5. Module → job duty table: tender setup → RFQ/RFP/pitch briefs; offer comparison and extraction → comparing agency offers; cost normalisation → multi-country comparability; scoring → structured evaluation with stakeholders; flags and checklists → negotiation and contract support with Legal; benchmarks → group price-benchmarking database; memo → decision support with named approval; audit log → traceability. Rows for the contract tracker, negotiation and e-auction log, reporting and blind scoring are added by those slices.
6. Formulas and the worked example (link to the plan).
7. Extraction check results (D28): from `docs/extraction-checks/`: fields correct / formatting / wrong / missed / invented, quotes passing the verbatim check, the retained-rebate clause on both paths, payment terms left "not stated", flags found / missed / extra per model; the model decision (Haiku for both calls) and its basis.
8. The role switcher is not access control.
9. Planted test cases (D21).
10. Known limitations: no auth; no VAT, indexation, live FX or payment-term valuation; text-only extraction (no OCR); in-memory LLM rate limit per process; benchmark medians per year only; print-to-PDF depends on the browser; the extraction check ran on four synthetic documents written for this demo, so it shows that the pipeline and its safeguards work, not how the models perform on real agency proposals; anything found in the final run.

## Files (as built)

- `seed/demo-tables.ts` (every demo table in delete order; `clearDemoData`), `seed/reset.ts` (`resetDemo(directUrl, now, options)`), `seed/reset-cli.ts` (`npm run demo:reset`), `seed/branch.ts` (`branchOf`, shared by the seed, the reset and the migrator).
- `seed/migrate-production.ts`, `seed/migrate-production-cli.ts` (`npm run db:migrate:production`).
- `src/app/api/demo/reset/route.ts`; `next.config.ts` (standalone output; the seed's data files traced into the reset route).
- `Dockerfile`, `.dockerignore`; `vercel.json` (optional, Vercel only).
- `.env.example`: `CRON_SECRET`; production commands listed.
- `README.md`, `LICENSE` (MIT), `docs/screenshots/*.webp` (6), `docs/plans/tender-evaluator/README.md` (tracker, D59).
- `tests/support/test-db.ts`: the test reset is now the demo reset (one way to reset).

## Tests

Integration (test branch): visitor edits (confirm a field, change an FX rate, create a tender with a brief, add an upload's rows, set a Legal review), reset, compare every table with a fresh seed (row counts and a checksum of seeded columns); idempotent; a failure mid-reset leaves the data unchanged; a read during the open reset transaction returns the complete pre-reset data. Route: 404 without the header, with a wrong secret, and when `CRON_SECRET` is unset; 200 with the right secret. Production migration guard: refusals as above. Every command in the README is run once before the PR.

## Verification

The five checks; the demo path walked offline (no key) and, if the owner keeps live mode available, once live; after deployment: the public URL walked and one reset request sent.

## What I need from the owner

1. **Hosting target**: Vercel, Netlify, Render, Fly.io, a container host, or another. This decides the build settings, whether the host can run a schedule, and the deployment notes.
2. **The public URL**: the host's default domain, or a custom domain you will point at it.
3. **Who runs the production commands**: you, from the README; or me, once, after your explicit OK in the PR.
4. **Live mode on the public demo**: off (recommended: nobody can spend the key), or on with the key and the 10-calls-per-hour cap per process.
5. **Reset schedule**: nightly at a time you choose (Europe/Prague), another interval, or manual only; and which scheduler sends the request (the host's cron if it has one, or another service you use).
6. **Repository visibility for the README**: it is private today; screenshots linked from `design-screenshots` only work for people with access. Public, or keep private and embed fewer images?
7. **README extras**: a licence (or none), your name or a contact line, and whether to mention that the demo was built with an AI assistant.

## As built

**Owner's answers (D59).** Host left open between Coolify on the owner's server and Vercel; the app stays host-agnostic (standalone output, `Dockerfile`), and both hosts are in the README. Default domain. The owner runs the production commands himself; nothing in this slice connected to production. Live mode off on the public demo, with a placeholder for a screen recording. Nightly reset at 03:00 Europe/Prague by the host's scheduler, plus the manual command. The repository becomes public later: history scanned (report in PR #18, nothing rewritten), screenshots in `docs/screenshots`. README with the author's name, a contact placeholder, MIT and "How this was built".

**Differences from the plan above:**

1. **Reset by emptying, not by seed ids.** The reset deletes every row of every demo table (children first) and runs the seed in the same transaction, instead of deleting only rows whose id is not a seed id. Same result, no per-table list of seed ids to keep in step (the planned additions to `seed/ids.ts` were not needed), and a new table cannot be forgotten: a unit test compares `DEMO_TABLES_DELETE_ORDER` with every table in the schema and checks that children come before the tables they reference. No `TRUNCATE`, which would block readers; `DELETE` keeps them on the pre-reset data until the commit.
2. **The test reset is the demo reset.** `resetTestDatabase` (e2e and integration setup) calls `resetDemo` instead of its own deletes. Global setup now puts `.env.local` into `process.env` before it imports the seed (as the scripts do); before, it worked only when `DATABASE_URL` was exported in the shell.
3. **Production migrator under `seed/`**, not `scripts/`: it shares the guard, branch check and URL resolution with the seed.
4. **Vercel schedule, not a cron.** Vercel now calls Cron Jobs legacy; its Schedules (beta) take an IANA timezone, so `vercel.json` says `0 3 * * *` in `Europe/Prague` instead of a UTC cron that drifts an hour in summer. It sends the same `Authorization: Bearer <CRON_SECRET>` header; preview branches start with it inactive.
5. **Coolify reads schedules in the server's timezone** (default UTC), not the instance timezone; the README says where to set it. The task runs `node -e "fetch(…)"` inside the container, because the slim image has no `curl`.
6. **Build-time placeholder.** `next build` loads the database module, which requires `DATABASE_URL`; the Docker build sets a placeholder on that one `RUN` line (the build never connects; nothing is kept in the image).

**Verified locally:** the image builds (422 MB) and, run against `dev`, reports healthy, runs as a non-root user, serves the pages, answers 404 / 404 / 200 on the reset route (none, wrong, right secret), and resets from the traced seed files; the Coolify task command run with `sh -c` inside the container returns 200. Not verified: a deployment on either host, and the first run of either scheduler.
