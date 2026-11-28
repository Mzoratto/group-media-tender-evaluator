import { compareFields, compareFlags, FORMATTING, type FieldRow, type FlagRow, type LiveField } from "@/domain/extraction-compare";
import { checkFields, checkFlags, decodeReturnedFields, type CheckedFlag, type ReturnedFlag } from "@/llm/extraction";
import type { PreparedOffer } from "./llm-runs";

// The tables and counts of an extraction check (D28), shared by `npm run llm:check` (live) and
// `npm run llm:rescore` (saved outputs, no calls).

/** A row of a re-scored summary whose returned value was never saved: it can be neither confirmed nor re-scored. */
export type UnsavedRow = { key: string; countryCode: string | null; outcome: "unsaved"; expected: unknown };
export type ReportRow = FieldRow | UnsavedRow;
export type ScoredOffer = { name: string; fields: ReportRow[]; flags: FlagRow[]; quotes: string; dropped: string[] };

/** The model's outputs as saved: the fields step's entries (valueJson) and the flags step's flags, untouched. */
export type SavedOutputs = { fields: { key: string; countryCode: string | null; valueJson?: string; value?: unknown; quote: string | null; location: string | null }[]; flags: ReturnedFlag[] };

export const OUTCOMES_NOTE = [
  "Outcomes: correct = the answer key's value exactly (decimals as numbers, lists in any order);",
  `formatting = the same value once the texts are normalised, counted apart from wrong values: "case" = ${FORMATTING.case}; "article" = ${FORMATTING.article};`,
  "wrong = a different value; missed = the key has a value and the model returned none; invented = a value where the key says not stated, or a field the key does not have.",
  "Quote: verified = found verbatim in the document by code; unverified = not found; not_stated = no value returned; absent = field not returned.",
].join(" ");

export const show = (v: unknown): string => (v === null || v === undefined ? "not stated" : JSON.stringify(v)).replace(/\|/g, "\\|");
export const where = (r: { key: string; countryCode: string | null }): string => (r.countryCode ? `${r.key} (${r.countryCode})` : r.key);
const outcomeText = (r: ReportRow): string => (r.outcome === "formatting" ? `formatting (${r.formatting})` : r.outcome);

/** "48 correct, 3 formatting (2 case, 1 article), 1 wrong, 0 missed, 0 invented" (+ unsaved, when there are any). */
export function countLine(rows: readonly ReportRow[]): string {
  const n = (o: ReportRow["outcome"]) => rows.filter((r) => r.outcome === o).length;
  const fmt = (f: "case" | "article") => rows.filter((r) => r.outcome === "formatting" && r.formatting === f).length;
  const parts = [`${n("correct")} correct`, `${n("formatting")} formatting (${fmt("case")} case, ${fmt("article")} article)`, `${n("wrong")} wrong`, `${n("missed")} missed`, `${n("invented")} invented`];
  if (n("unsaved") > 0) parts.push(`${n("unsaved")} not re-scorable (returned value not saved)`);
  return parts.join(", ");
}

export function flagLine(flags: readonly FlagRow[]): string {
  const n = (o: FlagRow["outcome"]) => flags.filter((f) => f.outcome === o).length;
  return `${n("found")} found, ${n("missed")} missed, ${n("extra")} extra (expected: the flags the code rules raise from the answer key)`;
}

/** An offer's run, from the models' outputs: decoded and checked exactly as the live path does, then compared. */
export function scoreOutputs(offer: PreparedOffer, outputs: SavedOutputs): ScoredOffer & { live: LiveField[]; liveFlags: CheckedFlag[] } {
  const decoded = decodeReturnedFields(outputs.fields);
  const checked = checkFields(offer.doc, offer.countries, decoded.fields);
  const flags = checkFlags(offer.doc, offer.countries, outputs.flags);
  const fields = compareFields(
    offer.answerKey.fields.map((f) => ({ key: f.key, countryCode: f.countryCode, value: f.value ?? null })),
    checked.fields,
  );
  const withValue = fields.filter((r) => r.returned !== null);
  return {
    name: offer.name,
    fields,
    flags: compareFlags(offer.expectedFlags, flags.kept),
    quotes: `${withValue.filter((r) => r.quote === "verified").length} of ${withValue.length} returned values verified in the document`,
    dropped: [...decoded.dropped, ...checked.dropped, ...flags.dropped],
    live: checked.fields,
    liveFlags: flags.kept,
  };
}

export function offerSection(o: ScoredOffer): string[] {
  const lines = [`### ${o.name}`, "", `Fields: ${countLine(o.fields)} (of ${o.fields.length}). Quotes: ${o.quotes}.`, `Flags: ${flagLine(o.flags)}.`, ""];
  const off = o.fields.filter((r) => r.outcome !== "correct");
  if (off.length > 0) {
    lines.push("| Field | Outcome | Answer key | Returned | Quote |", "|---|---|---|---|---|");
    for (const r of off) {
      lines.push(r.outcome === "unsaved" ? `| ${where(r)} | not re-scorable | ${show(r.expected)} | not saved | not saved |` : `| ${where(r)} | ${outcomeText(r)} | ${show(r.expected)} | ${show(r.returned)} | ${r.quote} |`);
    }
    lines.push("");
  }
  const unverified = o.fields.filter((r): r is FieldRow => r.outcome === "correct" && r.returned !== null && r.quote !== "verified");
  if (unverified.length > 0) lines.push(`Correct values whose quote was not found verbatim: ${unverified.map(where).join(", ")}.`, "");
  lines.push("| Flag | Outcome | Quote |", "|---|---|---|");
  for (const f of o.flags) lines.push(`| ${f.type} | ${f.outcome} | ${f.quote} |`);
  lines.push("");
  if (o.dropped.length > 0) lines.push(`Dropped by the checks (not stored): ${o.dropped.map((d) => `\`${d}\``).join("; ")}.`, "");
  return lines;
}
