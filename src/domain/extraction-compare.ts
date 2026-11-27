import Decimal from "decimal.js";

// The extraction check (D28): live output against the hand-prepared answer key, field by field and flag by flag.
// Pure; the command (scripts/llm-check.ts) runs the models and writes the summary.

type Quote = "verified" | "unverified" | "not_stated" | "absent";
export type KeyField = { key: string; countryCode: string | null; value: unknown };
export type LiveField = KeyField & { verification: "verified" | "unverified" | "not_stated" };
export type FieldRow = { key: string; countryCode: string | null; outcome: "correct" | "wrong" | "missed" | "invented"; quote: Quote; expected: unknown; returned: unknown };
export type FlagRow = { type: string; outcome: "found" | "missed" | "extra"; quote: Quote };

const DECIMAL = /^-?\d+(\.\d+)?$/;

/** List items compared loosely: case, spacing, a trailing full stop and a leading article do not count. */
function normaliseText(s: string): string {
  return s
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.;,]$/, "")
    .replace(/^(a|an|the) /, "");
}

/** Decimals as numbers, text lists as sets, other arrays order-insensitive, objects key by key. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === "string" && typeof b === "string") {
    return DECIMAL.test(a) && DECIMAL.test(b) ? new Decimal(a).equals(b) : a === b;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    if (a.every((x) => typeof x === "string") && b.every((x) => typeof x === "string")) {
      const left = new Set(a.map(normaliseText));
      const right = new Set(b.map(normaliseText));
      return left.size === right.size && [...left].every((x) => right.has(x));
    }
    const rest = [...b];
    return a.every((x) => {
      const i = rest.findIndex((y) => sameValue(x, y));
      if (i < 0) return false;
      rest.splice(i, 1);
      return true;
    });
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((k) => sameValue((a as Record<string, unknown>)[k] ?? null, (b as Record<string, unknown>)[k] ?? null));
  }
  return a === b;
}

const id = (f: { key: string; countryCode: string | null }): string => `${f.key}|${f.countryCode ?? ""}`;

export function compareFields(answerKey: readonly KeyField[], returned: readonly LiveField[]): FieldRow[] {
  const byId = new Map(returned.map((f) => [id(f), f]));
  const rows: FieldRow[] = answerKey.map((k) => {
    const r = byId.get(id(k));
    const value = r?.value ?? null;
    const quote: Quote = r ? r.verification : "absent";
    const base = { key: k.key, countryCode: k.countryCode, quote, expected: k.value ?? null, returned: value };
    if (k.value === null || k.value === undefined) return { ...base, outcome: value === null ? "correct" : "invented" };
    if (value === null) return { ...base, outcome: "missed" };
    return { ...base, outcome: sameValue(k.value, value) ? "correct" : "wrong" };
  });
  const known = new Set(answerKey.map(id));
  for (const r of returned) {
    if (!known.has(id(r)) && r.value !== null) rows.push({ key: r.key, countryCode: r.countryCode, outcome: "invented", quote: r.verification, expected: null, returned: r.value });
  }
  return rows;
}

/** Expected: the flag types the code rules raise from the answer key's fields. */
export function compareFlags(expected: readonly string[], returned: readonly { type: string; verification: Quote }[]): FlagRow[] {
  const quoteOf = (type: string): Quote => {
    const hits = returned.filter((f) => f.type === type);
    return hits.find((f) => f.verification === "verified")?.verification ?? hits[0]?.verification ?? "absent";
  };
  const want = [...new Set(expected)];
  const rows: FlagRow[] = want.map((type) => ({ type, outcome: returned.some((f) => f.type === type) ? "found" : "missed", quote: quoteOf(type) }));
  for (const type of new Set(returned.map((f) => f.type))) {
    if (!want.includes(type)) rows.push({ type, outcome: "extra", quote: quoteOf(type) });
  }
  return rows;
}

/** D29: the retained-rebate clause, on the fields path and on the flags path, each with a verified quote. */
export function rebateFinding(fields: readonly LiveField[], flags: readonly { type: string; verification: Quote }[]): { fields: boolean; flags: boolean } {
  const rebate = fields.find((f) => f.key === "rebate_pass_back" && f.countryCode === null);
  const policy = (rebate?.value as { policy?: string } | null | undefined)?.policy;
  return {
    fields: policy === "retained" && rebate?.verification === "verified",
    flags: flags.some((f) => f.type === "retained_rebate" && f.verification === "verified"),
  };
}

/** Tessaride states no payment terms: the field must stay "not stated". */
export function paymentFinding(fields: readonly LiveField[]): { leftNotStated: boolean; value: unknown } {
  const value = fields.find((f) => f.key === "payment_days" && f.countryCode === null)?.value ?? null;
  return { leftNotStated: value === null, value };
}
