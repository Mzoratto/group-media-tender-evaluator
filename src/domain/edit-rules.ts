import type Decimal from "decimal.js";
import { dec } from "@/domain/calc";

// Validation of buyer edits (pure). Values come back normalised as decimal strings for numeric columns.

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };
export type ParsedFields<T, K extends string> = { ok: true; value: T } | { ok: false; errors: Partial<Record<K, string>> };

/** Accepts "1234.5", "1234,5" and spaces as typed; never thousands separators. */
export function parseDecimal(input: string, maxDecimals: number): Decimal | null {
  const cleaned = input.replace(/[\s\u00a0\u202f]/g, "");
  const normalised = cleaned.includes(".") ? cleaned : cleaned.replace(",", ".");
  const pattern = new RegExp(`^-?\\d+(\\.\\d{1,${maxDecimals}})?$`);
  return pattern.test(normalised) ? dec(normalised) : null;
}

export function parseCoordinationCost(input: string): Parsed<string> {
  const value = parseDecimal(input, 2);
  if (!value || value.isNegative()) return { ok: false, error: "Enter an amount in EUR of 0 or more, with up to 2 decimals." };
  return { ok: true, value: value.toFixed(2) };
}

export function parseScenarioPercentages(low: string, high: string): ParsedFields<{ low: string; high: string }, "low" | "high"> {
  const l = parseDecimal(low, 2);
  const h = parseDecimal(high, 2);
  const errors: Partial<Record<"low" | "high", string>> = {};
  if (!l || l.lessThan(-90) || l.greaterThan(0)) errors.low = "Low must be between -90 and 0.";
  if (!h || h.lessThan(0) || h.greaterThan(300)) errors.high = "High must be between 0 and 300.";
  if (!l || !h || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { low: l.toFixed(2), high: h.toFixed(2) } };
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export type FxRateInput = { rate: string; date: string; source: string };

/** `today` is the ISO date the rate may not be later than. */
export function parseFxRate(input: FxRateInput, today: string): ParsedFields<FxRateInput, keyof FxRateInput> {
  const errors: Partial<Record<keyof FxRateInput, string>> = {};
  const rate = parseDecimal(input.rate, 6);
  if (!rate || !rate.greaterThan(0)) errors.rate = "Enter a rate greater than 0 with up to 6 decimals.";
  if (!isCalendarDate(input.date)) errors.date = "Enter the rate date as YYYY-MM-DD.";
  else if (input.date > today) errors.date = "The rate date cannot be in the future.";
  const source = input.source.trim();
  if (source.length < 1 || source.length > 80) errors.source = "Enter a source label of 1 to 80 characters.";
  if (!rate || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { rate: rate.toFixed(6), date: input.date, source } };
}

/** D24: percentage below which two options count as effectively equal. */
export function parseNearTieTolerance(input: string): Parsed<string> {
  const value = parseDecimal(input, 2);
  if (!value || value.isNegative() || value.greaterThan(20)) return { ok: false, error: "Enter a tolerance between 0 and 20 (%)." };
  return { ok: true, value: value.toFixed(2) };
}

/** Score near-ties: points (0–10) below which two options are effectively equal on score. */
export function parseScoreTolerance(input: string): Parsed<string> {
  const value = parseDecimal(input, 2);
  if (!value || value.isNegative() || value.greaterThan(10)) return { ok: false, error: "Enter a tolerance between 0 and 10 points." };
  return { ok: true, value: value.toFixed(2) };
}

export function parseReferenceCpm(input: string): Parsed<string> {
  const value = parseDecimal(input, 4);
  if (!value || !value.greaterThan(0)) return { ok: false, error: "Enter a CPM greater than 0 with up to 4 decimals." };
  return { ok: true, value: value.toFixed(4) };
}

/** Checklist item text (slice 04): 5–300 characters; "Placeholder:" at the start marks a placeholder. */
export function parseChecklistText(input: string): Parsed<{ text: string; isPlaceholder: boolean }> {
  const text = input.trim();
  if (text.length < 5 || text.length > 300) return { ok: false, error: "Write 5 to 300 characters." };
  return { ok: true, value: { text, isPlaceholder: text.startsWith("Placeholder:") } };
}

/** Optional note on a Legal review status; empty means none. */
export function parseReviewNote(input: string): Parsed<string | null> {
  const note = input.trim();
  if (note.length > 500) return { ok: false, error: "Keep the note under 500 characters." };
  return { ok: true, value: note === "" ? null : note };
}

/** Confirming or dismissing an LLM flag suggestion (D29) needs a reason of 10–500 characters. */
export function parseDecisionReason(input: string): Parsed<string> {
  const reason = input.trim();
  if (reason.length < 10) return { ok: false, error: "Write a reason of at least 10 characters." };
  if (reason.length > 500) return { ok: false, error: "Keep the reason under 500 characters." };
  return { ok: true, value: reason };
}

/** The draft brief (slice 08): markdown the buyer edits; up to 50,000 characters. */
export function parseBriefMarkdown(input: string): Parsed<string> {
  const text = input.replace(/\r\n/g, "\n").trimEnd();
  if (text.trim().length === 0) return { ok: false, error: "The brief cannot be empty. Generate the draft again or write it." };
  if (text.length > 50_000) return { ok: false, error: "Keep the brief under 50,000 characters." };
  return { ok: true, value: text };
}

/** A person's score (slice 05): whole number 1–5 and a comment of 10–1000 characters. */
export function parseScore(score: string, comment: string): ParsedFields<{ score: number; comment: string }, "score" | "comment"> {
  const errors: Partial<Record<"score" | "comment", string>> = {};
  const value = /^[1-5]$/.test(score.trim()) ? Number(score.trim()) : null;
  if (value === null) errors.score = "Choose a score from 1 to 5.";
  const text = comment.trim();
  if (text.length < 10 || text.length > 1000) errors.comment = "Write a comment of 10 to 1000 characters.";
  if (value === null || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { score: value, comment: text } };
}
