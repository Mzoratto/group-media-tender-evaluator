// Blind scoring (DS3, D53/D54), pure. While a tender is in blind mode and its quality scores are open, the people who
// score quality criteria see its bidders as "Bidder A", "Bidder B"... in a fixed order, on every page and in every
// export; procurement and Legal keep seeing names. Names live in fields and in stored text (audit notes, saved option
// labels, quotes from the offers, model reasoning), so the blinder rewrites strings wherever they occur, and the page
// applies it to its data before anything is rendered or sent to the browser.

/** Roles that score quality criteria and are blinded; procurement and Legal see names (D53). */
export const BLINDED_ROLES: readonly string[] = ["marketing", "media", "brand_crm"];

export type BlindState = { blindMode: boolean; scoresLocked: boolean };

/** Blind while the mode is on and scores are open, for a scoring role; names return once scores are locked (D54). */
export function viewerIsBlinded(state: BlindState, role: string): boolean {
  return state.blindMode && !state.scoresLocked && BLINDED_ROLES.includes(role);
}

export const BLIND_QUALITY_REASON =
  "While blind scoring is on, quality criteria are scored by the blinded scorers (marketing, media, brand and CRM). You see the bidders' names, so you score commercial criteria only.";

/**
 * While blind mode is on and scores are open, someone who sees the names (procurement, Legal) cannot score a quality
 * criterion; commercial criteria stay open to procurement (owner, after PR #23).
 */
export function blindBarsScore(state: BlindState, criterionKind: string, role: string): boolean {
  return state.blindMode && !state.scoresLocked && criterionKind === "quality" && !BLINDED_ROLES.includes(role);
}

/** A bidder's label by position: A..Z, then AA, AB... */
export function bidderLabel(index: number): string {
  let n = index;
  let letters = "";
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `Bidder ${letters}`;
}

export type Bidder = { offerId: string; agencyName: string; receivedOn: string };

/**
 * The fixed order (D53): by the day the offer arrived, then by offer id, never by name, so the order says nothing about
 * who is who. Returns the label per offer.
 */
export function bidderLabels(bidders: Bidder[]): Map<string, string> {
  const sorted = [...bidders].sort((a, b) => a.receivedOn.localeCompare(b.receivedOn) || a.offerId.localeCompare(b.offerId));
  return new Map(sorted.map((b, i) => [b.offerId, bidderLabel(i)]));
}

/** Words of a name that say nothing on their own; every other word of an agency's name is replaced too. */
const GENERIC_WORDS = new Set(["media", "network", "networks", "group", "agency", "agencies", "partners", "digital", "communications", "marketing", "company", "the", "and", "of"]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type Blinder = {
  active: boolean;
  /** The label shown for an offer, or null when the blinder is off. */
  label: (offerId: string) => string | null;
  text: (s: string) => string;
  /** The same data with every string rewritten; class instances (Decimal, Date) are left as they are. */
  deep: <T>(value: T) => T;
};

export const NO_BLINDING: Blinder = { active: false, label: () => null, text: (s) => s, deep: (v) => v };

/** Rewrites each agency's full name, then its distinctive words (whole words, any case), into its bidder label. */
export function makeBlinder(bidders: Bidder[]): Blinder {
  if (bidders.length === 0) return NO_BLINDING;
  const labels = bidderLabels(bidders);
  const rules: { pattern: RegExp; label: string }[] = [];
  // Longest names first, so a name that contains another is replaced whole.
  for (const b of [...bidders].sort((x, y) => y.agencyName.length - x.agencyName.length)) {
    rules.push({ pattern: new RegExp(`(?<![\\p{L}\\p{N}])${escape(b.agencyName)}(?![\\p{L}\\p{N}])`, "giu"), label: labels.get(b.offerId) as string });
  }
  for (const b of bidders) {
    for (const word of b.agencyName.split(/[^\p{L}\p{N}]+/u)) {
      if (word.length < 3 || GENERIC_WORDS.has(word.toLowerCase())) continue;
      rules.push({ pattern: new RegExp(`(?<![\\p{L}\\p{N}])${escape(word)}(?![\\p{L}\\p{N}])`, "giu"), label: labels.get(b.offerId) as string });
    }
  }
  const text = (s: string): string => rules.reduce((out, r) => out.replace(r.pattern, r.label), s);
  const deep = <T>(value: T): T => walk(value, text) as T;
  return { active: true, label: (offerId) => labels.get(offerId) ?? null, text, deep };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function walk(value: unknown, text: (s: string) => string): unknown {
  if (typeof value === "string") return text(value);
  if (Array.isArray(value)) return value.map((v) => walk(v, text));
  if (value instanceof Map) return new Map([...value].map(([k, v]) => [typeof k === "string" ? k : k, walk(v, text)]));
  if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, text)]));
  return value;
}
