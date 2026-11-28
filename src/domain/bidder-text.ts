import Decimal from "decimal.js";
import { countryName } from "@/domain/countries";
import { FIELD_LABELS } from "@/domain/offer-fields";
import { normaliseForQuote } from "@/domain/quote-check";

// Text sent to a bidder never contains another bidder's figures, name or wording (slice 12, D62). Pure: the caller
// passes every bidder's data and the tender's own figures and texts; nothing here reads the database.
//
// - Figures: a number in the text is blocked when it equals a figure in another bidder's offer, unless it is also one
//   of the recipient's own figures or the tender's (owner, slice 12: "our requested 60 days" stays allowed even when
//   another bidder quoted 60 days). "1,200" is read both as 1200 and as 1.2; dates and years are not figures.
// - Agency names: another bidder's full name, or its distinctive first word ("Ombrevale").
// - Passages: six or more consecutive words from another bidder's document or quotes that are not in the
//   recipient's own document or the tender's texts.

export type BidderField = { fieldKey: string; countryCode: string | null; values: unknown[]; sourceQuote: string | null };
export type Bidder = { offerId: string; agencyName: string; fields: BidderField[]; documentText: string[] };
export type TextContext = {
  bidders: Bidder[];
  /** Numbers that belong to the tender itself (budgets, splits, requested terms, rates, weights), as decimal strings. */
  tenderFigures: string[];
  /** The tender's own texts (title, brief): wording from them is never another bidder's. */
  tenderTexts: string[];
};
export type BlockedPart = { kind: "figure" | "agency_name" | "passage"; text: string; agencyName: string; detail: string };

const PASSAGE_WORDS = 6;
const GENERIC_WORDS = new Set(["media", "group", "agency", "network", "collective", "partners", "studio", "sample"]);
const DECIMAL = /^-?\d+(\.\d+)?$/;
const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";

const key = (d: Decimal) => d.toString();

/** Every number inside a stored field value: decimal strings, JS numbers, and numbers written in free text. */
function figuresInValue(value: unknown, out: Decimal[]): void {
  if (value === null || value === undefined || typeof value === "boolean") return;
  if (typeof value === "number") out.push(new Decimal(value));
  else if (typeof value === "string") {
    if (DECIMAL.test(value)) out.push(new Decimal(value));
    else for (const n of numbersIn(value)) out.push(...n.values);
  } else if (Array.isArray(value)) value.forEach((v) => figuresInValue(v, out));
  else if (typeof value === "object") Object.values(value as Record<string, unknown>).forEach((v) => figuresInValue(v, out));
}

type FoundNumber = { raw: string; start: number; end: number; values: Decimal[] };

/** Masks dates and years, which are never compared as figures. Keeps every offset so blocked parts quote the text exactly. */
function maskDates(text: string): string {
  const blank = (m: string) => " ".repeat(m.length);
  return text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, blank)
    .replace(/\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b/g, blank)
    .replace(new RegExp(`\\b\\d{1,2}(st|nd|rd|th)?\\s+(${MONTHS})\\b`, "gi"), blank)
    .replace(new RegExp(`\\b(${MONTHS})\\s+\\d{1,2}(st|nd|rd|th)?\\b`, "gi"), blank)
    .replace(/\b(19|20)\d{2}\b/g, blank);
}

/** Possible readings of a number as typed: separators may be thousands or decimal marks. */
function readings(raw: string): Decimal[] {
  const s = raw.replace(/[\s\u00a0\u202f]/g, "");
  const out = new Set<string>();
  const add = (v: string) => {
    if (DECIMAL.test(v)) out.add(new Decimal(v).toString());
  };
  const hasComma = s.includes(",");
  const hasDot = s.includes(".");
  if (hasComma && hasDot) {
    const last = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
    add(s.slice(0, last).replace(/[.,]/g, "") + "." + s.slice(last + 1));
  } else if (hasComma || hasDot) {
    const sep = hasComma ? "," : ".";
    const parts = s.split(sep);
    if (parts.length === 2) add(`${parts[0]}.${parts[1]}`);
    if (parts.slice(1).every((p) => p.length === 3)) add(parts.join(""));
  } else add(s);
  return [...out].map((v) => new Decimal(v));
}

export function numbersIn(text: string): FoundNumber[] {
  const masked = maskDates(text);
  const found: FoundNumber[] = [];
  const pattern = /\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)*/g;
  for (const m of masked.matchAll(pattern)) {
    const start = m.index ?? 0;
    // Part of a word or code ("CPM2", "A4"): not a figure.
    if (start > 0 && /[\p{L}]/u.test(masked[start - 1])) continue;
    found.push({ raw: text.slice(start, start + m[0].length), start, end: start + m[0].length, values: readings(m[0]) });
  }
  return found;
}

function fieldLabel(f: BidderField): string {
  const label = FIELD_LABELS[f.fieldKey] ?? f.fieldKey;
  return f.countryCode ? `${label}, ${countryName(f.countryCode)}` : label;
}

type Word = { norm: string; start: number; end: number };

function words(text: string): Word[] {
  const out: Word[] = [];
  const normalised = normaliseForQuote(text);
  // normaliseForQuote collapses whitespace, which shifts offsets; words are matched in the normalised text and the
  // blocked span is quoted from it.
  for (const m of normalised.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu)) {
    out.push({ norm: m[0].toLowerCase(), start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  return out;
}

function shingles(texts: string[]): Set<string> {
  const set = new Set<string>();
  for (const t of texts) {
    const w = words(t).map((x) => x.norm);
    for (let i = 0; i + PASSAGE_WORDS <= w.length; i++) set.add(w.slice(i, i + PASSAGE_WORDS).join(" "));
  }
  return set;
}

function bidderTexts(b: Bidder): string[] {
  const texts = [...b.documentText];
  for (const f of b.fields) {
    if (f.sourceQuote) texts.push(f.sourceQuote);
    for (const v of f.values) if (Array.isArray(v)) v.forEach((x) => typeof x === "string" && texts.push(x));
  }
  return texts;
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The parts of `text` that belong to a bidder other than the recipients; empty when the text may be sent. */
export function checkBidderText(text: string, recipientOfferIds: readonly string[], ctx: TextContext): BlockedPart[] {
  const recipients = ctx.bidders.filter((b) => recipientOfferIds.includes(b.offerId));
  const others = ctx.bidders.filter((b) => !recipientOfferIds.includes(b.offerId));
  const blocked: BlockedPart[] = [];

  // Figures.
  const allowed = new Set(ctx.tenderFigures.filter((f) => DECIMAL.test(f)).map((f) => key(new Decimal(f))));
  for (const b of recipients) for (const f of b.fields) for (const v of f.values) {
    const nums: Decimal[] = [];
    figuresInValue(v, nums);
    nums.forEach((n) => allowed.add(key(n)));
  }
  const owners = new Map<string, { agencyName: string; detail: string }>();
  for (const b of others) for (const f of b.fields) for (const v of f.values) {
    const nums: Decimal[] = [];
    figuresInValue(v, nums);
    for (const n of nums) if (!owners.has(key(n))) owners.set(key(n), { agencyName: b.agencyName, detail: fieldLabel(f) });
  }
  for (const n of numbersIn(text)) {
    if (n.values.some((v) => allowed.has(key(v)))) continue;
    const owner = n.values.map((v) => owners.get(key(v))).find(Boolean);
    if (owner) blocked.push({ kind: "figure", text: n.raw, ...owner });
  }

  // Agency names.
  const ownNames = new Set(recipients.flatMap((b) => [b.agencyName.toLowerCase(), b.agencyName.split(/\s+/)[0].toLowerCase()]));
  for (const b of others) {
    const first = b.agencyName.split(/\s+/)[0];
    const candidates = [b.agencyName, ...(first.length >= 5 && !GENERIC_WORDS.has(first.toLowerCase()) ? [first] : [])];
    for (const name of candidates) {
      if (ownNames.has(name.toLowerCase())) continue;
      const m = new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, "iu").exec(text);
      if (m) {
        blocked.push({ kind: "agency_name", text: m[0], agencyName: b.agencyName, detail: "another bidder's name" });
        break;
      }
    }
  }

  // Passages: maximal runs of words whose every six-word window is another bidder's and not the recipient's or the tender's.
  const allowedShingles = shingles([...recipients.flatMap(bidderTexts), ...ctx.tenderTexts]);
  const normalised = normaliseForQuote(text);
  const w = words(text);
  for (const b of others) {
    const theirs = shingles(bidderTexts(b));
    let i = 0;
    while (i + PASSAGE_WORDS <= w.length) {
      const at = (j: number) => w.slice(j, j + PASSAGE_WORDS).map((x) => x.norm).join(" ");
      if (theirs.has(at(i)) && !allowedShingles.has(at(i))) {
        let j = i;
        while (j + 1 + PASSAGE_WORDS <= w.length && theirs.has(at(j + 1)) && !allowedShingles.has(at(j + 1))) j++;
        const span = normalised.slice(w[i].start, w[j + PASSAGE_WORDS - 1].end);
        blocked.push({ kind: "passage", text: span, agencyName: b.agencyName, detail: "wording from another bidder's offer" });
        i = j + PASSAGE_WORDS;
      } else i++;
    }
  }
  return blocked;
}

/** One sentence per blocked part, for the form: what was blocked and whose it is. */
export function blockedMessage(p: BlockedPart): string {
  if (p.kind === "figure") return `“${p.text}” is a figure from ${p.agencyName}'s offer (${p.detail}).`;
  if (p.kind === "agency_name") return `“${p.text}” names another bidder, ${p.agencyName}.`;
  return `“${p.text}” is wording from ${p.agencyName}'s offer.`;
}
