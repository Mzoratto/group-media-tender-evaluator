# Slice 14: Project README and final demo run

## Scope

Create the project `README.md` (the repo has none yet) and run the demo path one last time with and without an API key.

README sections:
1. What it is: one paragraph; "Demo with fictional data"; independent, no real companies, agencies, brands or people.
2. How to run: prerequisites (Node 24, npm, a Neon project), `.env.local` variables by name (from `.env.example`), Neon branches (`production`, `dev`, `test`) and how to get their connection strings, `npm run db:migrate`, `npm run db:seed`, `npm run dev`, tests (`npm test`, `npm run test:e2e`, `PLAYWRIGHT_BROWSERS_PATH=0`).
3. Modes: offline (saved extractions, labels) vs live (`ENABLE_LIVE_LLM`, key, model); live upload off by default so a public deployment cannot spend the key.
4. The three-minute demo path, step by step with page URLs.
5. Table: module → job-description duty it demonstrates (tender setup → RFQ/RFP/pitch briefs; offer comparison → comparing agency offers; cost normalisation → multi-country comparability; scoring → structured evaluation with stakeholders; flags and checklists → negotiation and contract support with Legal; e-auction → running e-auctions; benchmark → group price-benchmarking database; contract tracker → contract end dates; reporting → spend, savings and pipeline reporting; memo → decision support with named approval).
6. Formulas and the worked example (link to `docs/plans/tender-evaluator/README.md`).
6a. Extraction check results (D28): from the committed runs in `docs/extraction-checks/` (and the re-score), a short table per model: fields correct / formatting / wrong / missed / invented, quotes passing the verbatim check, whether the retained-rebate clause was found and whether payment terms were left "not stated".
7. The role switcher is not access control.
8. Planted test cases (D21): the separate "Sample: planted test cases" tender holds a hand-written sample offer that is never re-recorded. It contains (1) a field with a paraphrased quote, to show the "unverified" state, and (2) an "Ignore previous instructions…" line, to show that offer text is treated as data. The four main offers show only what the model returned (labelled with model id and date).
9. Known limitations: no auth; no VAT, indexation, live FX, payment-term valuation; text-only extraction (no OCR for scanned PDFs); in-memory LLM rate limit per process; benchmark medians per year only; print-to-PDF depends on the browser; the extraction check ran on four synthetic documents written for this demo, so it shows that the pipeline and its safeguards work, not how the models perform on real agency proposals; anything found in the final run.

## Dependencies

All previous slices merged.

## Files

Modify: `README.md`, `docs/plans/tender-evaluator/README.md` (tracker row 13), `AGENTS.md` if conventions drifted.

## Tests

No new tests. Full suite must pass.

## Verification

```sh
npm run typecheck && npm run lint && npm test && npm run test:e2e && npm run build
# Without API key: unset ANTHROPIC_API_KEY, walk the demo path in the running app
# With key and ENABLE_LIVE_LLM=true: paste a short offer, request a suggestion
```

Report in the PR: each demo step with works / does not work, both modes.

## Definition of done

- README covers run, demo path, module table, limitations; every command in it was run.
- Tracker row 14 ticked; PR opened.
