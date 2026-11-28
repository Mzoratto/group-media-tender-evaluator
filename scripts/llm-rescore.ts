import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { compareFlags, matchValue, paymentFinding, rebateFinding, type FieldRow, type FlagRow } from "@/domain/extraction-compare";
import { FLAG_TYPES } from "@/domain/flags";
import { checkFlags } from "@/llm/extraction";
import type { CheckOutputs } from "./llm-check";
import type { FlagsRunOutputs } from "./llm-flags";
import { countLine, offerSection, OUTCOMES_NOTE, scoreOutputs, type ReportRow, type SavedOutputs, type ScoredOffer } from "./extraction-report";
import { prepareMainOffers, type PreparedOffer } from "./llm-runs";

// npm run llm:rescore: re-scores saved extraction runs with the current comparison (D28), without model calls.
// Writes docs/extraction-checks/<date>-rescore.md. Sources:
// - complete: the committed recordings (seed/extractions/recorded) and every <check>.outputs.json; every field is
//   decoded, quote-checked and compared again, exactly as the live path does;
// - partial: a check summary written before outputs were saved. It holds the returned value of every row that was
//   not correct; those are re-scored. A row it counted correct was equal under the old rule, which compared text
//   exactly except inside text lists (there it ignored case, spacing, a trailing full stop and a leading article):
//   a correct non-list row is still correct; a correct text list cannot be told apart and is reported as such.

const DIR = path.join(process.cwd(), "docs", "extraction-checks");
const RECORDED = path.join(process.cwd(), "seed", "extractions", "recorded");

/**
 * The flag types offered to the model by every run saved before the ownership rule entered the prompt (PR #16,
 * 2026-11-28): all but ownership_not_client. Runs saved since record the list they were offered (flagTypesOffered).
 */
const OFFERED_BEFORE_OWNERSHIP_RULE: readonly string[] = FLAG_TYPES.filter((t) => t !== "ownership_not_client");

/**
 * A recording without flagTypesOffered: the one of 2026-11-27 had the old prompt; the one of 2026-11-28 was made
 * after PR #16 merged, with the prompt that names ownership_not_client. (The Haiku flags-only runs of the same day,
 * made before PR #16, carry their list in their own files.) Recordings from now on carry the list.
 */
const offeredByRecording = (file: { recordedOn: string; flagTypesOffered?: string[] }): readonly string[] =>
  file.flagTypesOffered ?? (file.recordedOn < "2026-11-28" ? OFFERED_BEFORE_OWNERSHIP_RULE : FLAG_TYPES);

type RunReport = { title: string; source: string; complete: boolean; flagsModel: string; offered: readonly string[]; offers: ScoredOffer[]; findings: string[] };
/** A run of the flags call only (npm run llm:flags). */
type FlagsRun = { title: string; source: string; flagsModel: string; offered: readonly string[]; offers: { name: string; flags: FlagRow[]; expected: string[] }[] };

const isTextList = (v: unknown): boolean => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string");
const yes = (b: boolean) => (b ? "yes" : "no");

function completeRun(
  title: string,
  source: string,
  offers: PreparedOffer[],
  outputs: Record<string, SavedOutputs>,
  flags: { model: string; offered: readonly string[] },
): RunReport {
  const scored = offers.map((o) => {
    const out = outputs[o.key];
    if (!out) throw new Error(`${source}: no outputs for ${o.key}`);
    return { offer: o, ...scoreOutputs(o, out) };
  });
  const ombrevale = scored.find((s) => s.offer.key === "ombrevale");
  const tessaride = scored.find((s) => s.offer.key === "tessaride");
  const rebate = ombrevale ? rebateFinding(ombrevale.live, ombrevale.liveFlags) : null;
  const payment = tessaride ? paymentFinding(tessaride.live) : null;
  return {
    title,
    source,
    complete: true,
    flagsModel: flags.model,
    offered: flags.offered,
    offers: scored,
    findings: [
      `Retained-rebate clause, fields path: ${rebate ? yes(rebate.fields) : "n/a"}; flags path: ${rebate ? yes(rebate.flags) : "n/a"}.`,
      `Tessaride payment terms left as "not stated": ${payment ? yes(payment.leftNotStated) : "n/a"}.`,
    ],
  };
}

function flagsOnlyRun(out: FlagsRunOutputs, source: string, offers: PreparedOffer[]): FlagsRun {
  return {
    title: `Flags only: ${out.models.flags}, run ${out.run} on ${out.ranOn}`,
    source,
    flagsModel: out.models.flags,
    offered: out.flagTypesOffered,
    offers: offers.map((o) => {
      const saved = out.offers[o.key];
      if (!saved) throw new Error(`${source}: no outputs for ${o.key}`);
      return { name: o.name, expected: o.expectedFlags, flags: compareFlags(o.expectedFlags, checkFlags(o.doc, o.countries, saved.flags).kept) };
    }),
  };
}

/** A table row of an old summary: `| key (CC) | outcome | key value | returned | quote |`, with `|` escaped as `\|`. */
const cells = (line: string): string[] =>
  line
    .slice(2, -2)
    .split(/(?<!\\) \| /)
    .map((c) => c.replace(/\\\|/g, "|"));
const value = (cell: string): unknown => (cell === "not stated" ? null : JSON.parse(cell));
const fieldId = (cell: string): { key: string; countryCode: string | null } => {
  const m = /^(\S+)(?: \(([A-Z]{2})\))?$/.exec(cell);
  if (!m) throw new Error(`Unreadable field cell: ${cell}`);
  return { key: m[1], countryCode: m[2] ?? null };
};

function partialRun(md: string, file: string, offers: PreparedOffer[]): RunReport {
  const title = /^# (.+)$/m.exec(md)?.[1] ?? file;
  const sections = md.split(/^### /m).slice(1);
  const scored: ScoredOffer[] = sections.map((section) => {
    const name = section.slice(0, section.indexOf("\n")).trim();
    const offer = offers.find((o) => o.name === name);
    if (!offer) throw new Error(`${file}: unknown offer ${name}`);
    const lines = section.split("\n");
    const saved = new Map<string, ReportRow>();
    for (const line of lines.filter((l) => /^\| \S+( \([A-Z]{2}\))? \| (wrong|missed|invented) \| /.test(l))) {
      const [id, outcome, expected, returned, quote] = cells(line);
      const { key, countryCode } = fieldId(id);
      const base = { key, countryCode, expected: value(expected), returned: value(returned), quote: quote as FieldRow["quote"] };
      saved.set(`${key}|${countryCode ?? ""}`, outcome === "wrong" ? { ...base, ...matchValue(base.expected, base.returned) } : { ...base, outcome: outcome as "missed" | "invented" });
    }
    const fields: ReportRow[] = offer.answerKey.fields.map((k) => {
      const row = saved.get(`${k.key}|${k.countryCode ?? ""}`);
      if (row) return row;
      const expected = k.value ?? null;
      if (isTextList(expected)) return { key: k.key, countryCode: k.countryCode, outcome: "unsaved", expected };
      return { key: k.key, countryCode: k.countryCode, outcome: "correct", expected, returned: expected, quote: "verified" };
    });
    // Invented fields the key does not have.
    for (const [id, row] of saved) if (!offer.answerKey.fields.some((k) => `${k.key}|${k.countryCode ?? ""}` === id)) fields.push(row);
    // The summary lists every flag the run returned (found or extra); compare them with today's expected set.
    const returned = lines
      .filter((l) => /^\| [a-z_]+ \| (found|extra) \| /.test(l))
      .map((l) => {
        const [type, , quote] = cells(l);
        return { type, verification: quote as FlagRow["quote"] };
      });
    const flags = compareFlags(offer.expectedFlags, returned);
    const quotes = /Quotes: (.+?)\.$/m.exec(section)?.[1] ?? "not saved";
    return { name, fields, flags, quotes: `${quotes} (as first reported)`, dropped: [] };
  });
  const findings = md
    .split("\n")
    .filter((l) => l.startsWith("- "))
    .map((l) => `${l.slice(2)} (as first reported; the scoring rule does not affect it)`);
  const flagsModel = /\+ (\S+) \(flags\)/.exec(title)?.[1] ?? "unknown";
  return { title, source: path.relative(process.cwd(), file), complete: false, flagsModel, offered: OFFERED_BEFORE_OWNERSHIP_RULE, offers: scored, findings };
}

function runSection(r: RunReport): string[] {
  const all = r.offers.flatMap((o) => o.fields);
  return [
    `## ${r.title}`,
    "",
    `Source: \`${r.source}\` (${r.complete ? "complete outputs: every field decoded, quote-checked and compared again" : "a summary written before outputs were saved: only the rows it did not count as correct carry the returned value"}).`,
    "",
    ...r.findings.map((f) => `- ${f}`),
    "",
    `Fields over the four offers: ${countLine(all)}.`,
    "",
    ...r.offers.flatMap(offerSection),
  ];
}

/** "7 found, 1 missed, 1 extra"; with `offered`, only the expected flags the run's prompt could name. */
function flagCounts(rows: readonly FlagRow[], offered?: readonly string[]): string {
  const counted = offered ? rows.filter((r) => r.outcome !== "missed" || offered.includes(r.type)) : rows;
  const n = (o: FlagRow["outcome"]) => counted.filter((f) => f.outcome === o).length;
  return `${n("found")} found, ${n("missed")} missed, ${n("extra")} extra`;
}

async function main(): Promise<void> {
  const offers = await prepareMainOffers();
  const runs: RunReport[] = [];
  const flagsRuns: FlagsRun[] = [];

  // The recordings the seed uses (npm run llm:record), complete.
  const recorded: Record<string, SavedOutputs> = {};
  let recordedModels = "";
  let recordedFlagsModel = "";
  let recordedOffered: readonly string[] = FLAG_TYPES;
  for (const o of offers) {
    const file = JSON.parse(await readFile(path.join(RECORDED, `${o.key}.json`), "utf8")) as SavedOutputs & {
      fieldsModel: string;
      flagsModel: string;
      recordedOn: string;
      flagTypesOffered?: string[];
    };
    recorded[o.key] = { fields: file.fields, flags: file.flags };
    recordedModels = `${file.fieldsModel} (fields) + ${file.flagsModel} (flags), recorded on ${file.recordedOn}`;
    recordedFlagsModel = file.flagsModel;
    recordedOffered = offeredByRecording(file);
  }
  runs.push(completeRun(`Recorded run: ${recordedModels}`, "seed/extractions/recorded/*.json", offers, recorded, { model: recordedFlagsModel, offered: recordedOffered }));

  const files = (await readdir(DIR)).sort();
  for (const name of files.filter((f) => f.endsWith(".outputs.json"))) {
    const out = JSON.parse(await readFile(path.join(DIR, name), "utf8")) as CheckOutputs | FlagsRunOutputs;
    const source = `docs/extraction-checks/${name}`;
    if ("kind" in out && out.kind === "flags-only") flagsRuns.push(flagsOnlyRun(out, source, offers));
    else {
      const check = out as CheckOutputs;
      const offered = check.flagTypesOffered ?? OFFERED_BEFORE_OWNERSHIP_RULE;
      runs.push(completeRun(`Extraction check: ${check.models.fields} (fields) + ${check.models.flags} (flags), run on ${check.ranOn}`, source, offers, check.offers, { model: check.models.flags, offered }));
    }
  }
  for (const name of files.filter((f) => /^\d{4}-\d{2}-\d{2}-.+\.md$/.test(f) && !f.endsWith("-rescore.md") && !files.includes(f.replace(/\.md$/, ".outputs.json")))) {
    runs.push(partialRun(await readFile(path.join(DIR, name), "utf8"), path.join(DIR, name), offers));
  }

  const flagRows = [
    ...runs.map((r) => ({ title: r.title, model: r.flagsModel, offered: r.offered, rows: r.offers.flatMap((o) => o.flags) })),
    ...flagsRuns.map((r) => ({ title: r.title, model: r.flagsModel, offered: r.offered, rows: r.offers.flatMap((o) => o.flags) })),
  ].sort((a, b) => a.model.localeCompare(b.model) || a.title.localeCompare(b.title));
  const expectedTotal = offers.reduce((n, o) => n + new Set(o.expectedFlags).size, 0);
  const date = new Date().toISOString().slice(0, 10);
  const md = [
    "# Extraction checks, re-scored",
    "",
    `Re-scored on ${date} with \`npm run llm:rescore\`: no model calls; the saved outputs are compared with the hand-prepared answer key again.`,
    "",
    OUTCOMES_NOTE,
    "",
    "A partial source counted a row correct under the old rule, which compared text exactly except inside text lists (case, spacing, a trailing full stop and a leading article ignored). A correct row that is not a text list is therefore still correct; a correct text list may be correct or formatting under the new rule, and its returned text was not saved: it is listed as not re-scorable.",
    "",
    "## Flags model comparison",
    "",
    `Expected flags: the ${expectedTotal} the code rules raise from the answer key over the four offers (${offers.map((o) => `${o.name}: ${[...new Set(o.expectedFlags)].join(", ")}`).join("; ")}). ${flagRows.filter((r) => !r.offered.includes("ownership_not_client")).length} of the ${flagRows.length} runs below were offered a prompt that did not yet name \`ownership_not_client\` (the rule was added on 2026-11-28), so they could not return it; the fourth column leaves out expected flags a run's prompt could not name.`,
    "",
    "| Run | Flags model | Against all expected flags | Against the flags its prompt could name | Extra flags |",
    "|---|---|---|---|---|",
    ...flagRows.map(
      (r) =>
        `| ${r.title} | \`${r.model}\` | ${flagCounts(r.rows)} | ${flagCounts(r.rows, r.offered)} | ${
          r.rows
            .filter((f) => f.outcome === "extra")
            .map((f) => f.type)
            .join(", ") || "none"
        } |`,
    ),
    "",
    "## Totals",
    "",
    "| Run | Source | Fields over the four offers | Flags |",
    "|---|---|---|---|",
    ...runs.map((r) => `| ${r.title} | ${r.complete ? "complete" : "partial"} | ${countLine(r.offers.flatMap((o) => o.fields))} | ${flagCounts(r.offers.flatMap((o) => o.flags))} |`),
    "",
    ...runs.flatMap(runSection),
  ].join("\n");
  const out = path.join(DIR, `${date}-rescore.md`);
  await writeFile(out, `${md}\n`);
  for (const r of flagRows) console.log(`${r.title} [${r.model}]: flags ${flagCounts(r.rows)}; of those its prompt could name: ${flagCounts(r.rows, r.offered)}`);
  for (const r of runs) console.log(`${r.title}: fields ${countLine(r.offers.flatMap((o) => o.fields))}`);
  console.log(`Written to ${path.relative(process.cwd(), out)}.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
