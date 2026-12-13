<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Project conventions

Plan and decisions: `docs/plans/tender-evaluator/README.md` (one file per slice next to it). Work one slice at a time, one branch and one PR per slice.

- npm, Node 24, TypeScript strict, `@/*` → `src/*`. Next.js 16 App Router; Cache Components off (D13); pages that read the database call `await connection()`.
- All cost, currency, scoring and date maths lives in `src/domain/calc/` (pure, imports only `decimal.js`; public surface `src/domain/calc/index.ts`). Never JS floats for money: `dec("…")` in code, Postgres `numeric` read as strings. Round only in `src/domain/calc/format.ts`.
- FX rate = local units per 1 EUR; EUR = local / rate. Show the formula and rate beside every converted number; currency in every money column header.
- Offer fields: keys and zod schemas in `src/domain/offer-fields.ts`. SQL NULL = "not stated". A field counts only when `confirmed` or `corrected` (`src/domain/offer-terms.ts`). Never fill from the benchmark.
- Database: Drizzle schema per feature in `src/db/schema/`, migrations in `drizzle/` (`npm run db:generate`). App uses pooled `DATABASE_URL`; migrations and seed use `DATABASE_URL_UNPOOLED` (`src/db/target.ts`). Neon branches: `production` (demo data), `dev` (local), `test` (tests only; guarded).
- Seed: `seed/` is the single source of the fictional data; idempotent upserts by fixed ids (`seed/ids.ts`); dates relative to the seed day. Sample tenders (`is_sample`) never count in reports, savings or the benchmark (D22).
- Tests: `npm test` (Vitest unit + integration on the `test` branch), `npm run test:e2e` (Playwright demo path, no API key; browsers in `node_modules`). Never print secrets; name missing variables only.
- No real company, agency, brand or person names; every page shows "Demo with fictional data".

# CI and risk tiers

`.github/workflows/ci.yml` runs on every non-draft PR; on a draft, only `drop-human-ok` runs (a push to a PR that has the label). `verify` runs `npm ci`, `npm run typecheck`, `npm run lint` and `npx vitest run --project unit`. `automerge` turns auto-merge off when it is on, at every tier, and never turns it on. `gate`, the only required check, classifies the PR with main's `scripts/ci/risk-tier` and runs `scripts/ci/gate`; it fails when `verify` or `automerge` did not succeed.

- **Never give this workflow secrets or caching.** `verify` runs the PR's code under `pull_request_target`: that code could read any secret, and a cache it saved would land in main's cache scope.
- **Tier 0:** only `docs/**/*.md` outside `docs/plans/`. `gate` passes without a review; the owner merges it like every other PR. The plan, its non-goals and the decision table (`docs/plans/`) are tier 1.
- **Tier 1:** everything else that isn't tier 2, `README.md` included. It needs the owner's `code-review` commit status, set by the review that pushing from the owner's Mac starts (omp-skills' push route).
- **Tier 2:** the paths listed in `scripts/ci/risk-tier` (CI and agent config, `.env*` files, schema and migrations, `src/domain/calc/`, every route handler under `src/app/`, auth, `src/llm/` and the live-mode switch, the configs `verify` relies on, dependencies and deployment), or a binary change. It also needs the owner's `human-ok` label, which approves the commit it was added on:
  - `gate` counts the label only in the run that the owner adding it started. A push, a reopen, marking ready, another label or another account adding it starts a run that does not count it;
  - the `drop-human-ok` job removes the label on every push, drafts included;
  - the owner adds it again after reviewing the new commits.
- **Agents never merge, label, set statuses or change branch protection.** The owner merges every PR, tier 0 included. PRs from forks never pass `gate`.
- **Accounts:** `gate` trusts only the repository owner (`github.repository_owner`). `human-ok` counts only when the owner added it (the `labeled` event's sender). The `code-review` status counts only when the owner set it: `gate` reads the latest one on the head commit and who created it, and a status from any other account, or one whose creator can't be read, counts as missing. A collaborator's labels and statuses never get a tier 1 or 2 PR through `gate`.
- **Branches pushed from `dev1`** get no push review there. The owner reviews the head on the Mac, read-only (the session runs nothing from the branch), with `~/omp-skills` on a clean `main`:

  ```sh
  cd ~/group-media-tender-evaluator
  git fetch origin main <branch>
  ~/omp-skills/scripts/skill-router review origin/main "$(git rev-parse origin/<branch>)" <branch>
  ```

  It sets the owner's `code-review` status and re-runs `gate`. For tier 2, the owner then adds `human-ok`.
- **Repository settings this needs** (owner only): a `human-ok` label, and branch protection on `main` requiring the `gate` check from the GitHub Actions app. Without the required check, nothing waits for `gate`.
- **Actions policy 29930** (`allow-pull-request-target-ci`, active, decision D69): it allows the `pull_request_target` event for `.github/workflows/ci.yml` only, with no actor restriction. GitHub blocks `pull_request_target` on public repositories unless a policy allows it. Without this policy, or if `ci.yml` is renamed, every PR's run ends in `startup_failure`, and no PR can pass `gate`. To check it exists: `gh api repos/Mzoratto/group-media-tender-evaluator/actions/policies/29930 --jq '{name, enforcement, conditions, rules}'`.
- The definition of done below still needs all five checks, run locally: CI's `verify` covers only part of them.

# Definition of done

A slice or fix is done when its pull request is open and its body names the commit SHA the checks ran on and shows, for that commit:

1. The five checks, in this order, each with its exit code: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run build`. Rerun a failure caused by a network outage (Neon connect errors) and say so in the PR body; fix any other failure first.
2. UI changes: one screenshot per width (390, 768 and 1440 px) for each changed page, and each new control reachable and operable by keyboard with a visible focus outline.
3. Report or export changes: the XLSX total and the dashboard total, written side by side.

Changes that touch only Markdown skip the checks; say so in the PR body.

Then stop: do not merge, and do not start the next slice until the owner says so.
