import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { matchValue, paymentFinding, rebateFinding, type FieldRow, type FlagRow } from "@/domain/extraction-compare";
import type { CheckOutputs } from "./llm-check";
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

type RunReport = { title: string; source: string; complete: boolean; offers: ScoredOffer[]; findings: string[] };

const isTextList = (v: unknown): boolean => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string");
const yes = (b: boolean) => (b ? "yes" : "no");

function completeRun(title: string, source: string, offers: PreparedOffer[], outputs: Record<string, SavedOutputs>): RunReport {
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
    offers: scored,
    findings: [
      `Retained-rebate clause, fields path: ${rebate ? yes(rebate.fields) : "n/a"}; flags path: ${rebate ? yes(rebate.flags) : "n/a"}.`,
      `Tessaride payment terms left as "not stated": ${payment ? yes(payment.leftNotStated) : "n/a"}.`,
    ],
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
    const flags: FlagRow[] = lines
      .filter((l) => /^\| [a-z_]+ \| (found|missed|extra) \| /.test(l))
      .map((l) => {
        const [type, outcome, quote] = cells(l);
        return { type, outcome: outcome as FlagRow["outcome"], quote: quote as FlagRow["quote"] };
      });
    const quotes = /Quotes: (.+?)\.$/m.exec(section)?.[1] ?? "not saved";
    return { name, fields, flags, quotes: `${quotes} (as first reported)`, dropped: [] };
  });
  const findings = md
    .split("\n")
    .filter((l) => l.startsWith("- "))
    .map((l) => `${l.slice(2)} (as first reported; the scoring rule does not affect it)`);
  return { title, source: path.relative(process.cwd(), file), complete: false, offers: scored, findings };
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

async function main(): Promise<void> {
  const offers = await prepareMainOffers();
  const runs: RunReport[] = [];

  // The recordings the seed uses (npm run llm:record), complete.
  const recorded: Record<string, SavedOutputs> = {};
  let recordedModels = "";
  for (const o of offers) {
    const file = JSON.parse(await readFile(path.join(RECORDED, `${o.key}.json`), "utf8")) as SavedOutputs & { fieldsModel: string; flagsModel: string; recordedOn: string };
    recorded[o.key] = { fields: file.fields, flags: file.flags };
    recordedModels = `${file.fieldsModel} (fields) + ${file.flagsModel} (flags), recorded on ${file.recordedOn}`;
  }
  runs.push(completeRun(`Recorded run: ${recordedModels}`, "seed/extractions/recorded/*.json", offers, recorded));

  const files = (await readdir(DIR)).sort();
  for (const name of files.filter((f) => f.endsWith(".outputs.json"))) {
    const out = JSON.parse(await readFile(path.join(DIR, name), "utf8")) as CheckOutputs;
    runs.push(completeRun(`Extraction check: ${out.models.fields} (fields) + ${out.models.flags} (flags), run on ${out.ranOn}`, `docs/extraction-checks/${name}`, offers, out.offers));
  }
  for (const name of files.filter((f) => /^\d{4}-\d{2}-\d{2}-.+\.md$/.test(f) && !f.endsWith("-rescore.md") && !files.includes(f.replace(/\.md$/, ".outputs.json")))) {
    runs.push(partialRun(await readFile(path.join(DIR, name), "utf8"), path.join(DIR, name), offers));
  }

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
    "## Totals",
    "",
    "| Run | Source | Fields over the four offers | Flags |",
    "|---|---|---|---|",
    ...runs.map((r) => {
      const flags = r.offers.flatMap((o) => o.flags);
      const n = (o: FlagRow["outcome"]) => flags.filter((f) => f.outcome === o).length;
      return `| ${r.title} | ${r.complete ? "complete" : "partial"} | ${countLine(r.offers.flatMap((o) => o.fields))} | ${n("found")} found, ${n("missed")} missed, ${n("extra")} extra |`;
    }),
    "",
    ...runs.flatMap(runSection),
  ].join("\n");
  const out = path.join(DIR, `${date}-rescore.md`);
  await writeFile(out, `${md}\n`);
  for (const r of runs) console.log(`${r.title}: ${countLine(r.offers.flatMap((o) => o.fields))}`);
  console.log(`Written to ${path.relative(process.cwd(), out)}.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
