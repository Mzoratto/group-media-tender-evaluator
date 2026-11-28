// The live LLM calls made for one offer, per model (slice 09 follow-up), as shown on the review screen.

export type ModelUsage = { model: string; purposes: string[]; calls: number; failed: number; inputTokens: number; outputTokens: number };

const PURPOSE: Record<string, string> = { fields: "fields", flags: "flags", suggest_score: "score suggestions" };
const n = (x: number): string => x.toLocaleString("en-GB");
const calls = (x: number): string => `${x} ${x === 1 ? "call" : "calls"}`;

/** A total line, then one line per model; `lines` is empty when no live call was made for the offer. */
export function usageText(rows: readonly ModelUsage[]): { total: string; lines: string[] } {
  if (rows.length === 0) return { total: "Live model calls for this offer: none made from this app", lines: [] };
  const sum = (k: "calls" | "inputTokens" | "outputTokens") => rows.reduce((t, r) => t + r[k], 0);
  return {
    total: `Live model calls for this offer: ${calls(sum("calls"))} · ${n(sum("inputTokens"))} input and ${n(sum("outputTokens"))} output tokens`,
    lines: rows.map(
      (r) =>
        `${r.model}: ${calls(r.calls)} (${r.purposes.map((p) => PURPOSE[p] ?? p).join(", ")})${r.failed > 0 ? `, ${r.failed} unusable` : ""} · ${n(r.inputTokens)} input, ${n(r.outputTokens)} output`,
    ),
  };
}
