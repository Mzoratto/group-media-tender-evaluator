import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvLocal } from "@/db/target";
import { compareFields, compareFlags, paymentFinding, rebateFinding, type FieldRow, type FlagRow } from "@/domain/extraction-compare";
import { AnthropicProvider } from "@/llm/anthropic";
import { llmModels, type LlmModels } from "@/llm/config";
import { followedPlantedInstruction, PLANTED_INSTRUCTION, runMainOffers, runPlantedSample, totalUsage, type OfferRun } from "./llm-runs";

// npm run llm:check [-- --both <model id>]
// Live extraction (both calls) on the four main seeded offers and the planted sample, compared with the
// hand-prepared answer key field by field (D28, D30). Writes docs/extraction-checks/<date>-<fields>-<flags>.md.
// Defaults: LLM_MODEL for fields, LLM_MODEL_FLAGS (or LLM_MODEL) for flags; --both runs one model for both calls.
// Prints model ids and token counts, never the API key.

function modelsFromArgs(argv: string[]): LlmModels {
  const i = argv.indexOf("--both");
  if (i < 0) return llmModels();
  const id = argv[i + 1];
  if (!id) throw new Error("--both needs a model id");
  return { fields: id, flags: id, flagsFallback: false };
}

const OUTCOMES: FieldRow["outcome"][] = ["correct", "wrong", "missed", "invented"];
const show = (v: unknown): string => (v === null || v === undefined ? "not stated" : JSON.stringify(v)).replace(/\|/g, "\\|");
const where = (r: { key: string; countryCode: string | null }) => (r.countryCode ? `${r.key} (${r.countryCode})` : r.key);

function offerSection(run: OfferRun, fields: FieldRow[], flags: FlagRow[]): string[] {
  const count = (o: FieldRow["outcome"]) => fields.filter((r) => r.outcome === o).length;
  const verified = fields.filter((r) => r.returned !== null && r.quote === "verified").length;
  const withValue = fields.filter((r) => r.returned !== null).length;
  const lines = [
    `### ${run.name}`,
    "",
    `Fields: ${OUTCOMES.map((o) => `${count(o)} ${o}`).join(", ")} (of ${fields.length}). Quotes: ${verified} of ${withValue} returned values verified in the document.`,
    `Flags: ${flags.filter((f) => f.outcome === "found").length} found, ${flags.filter((f) => f.outcome === "missed").length} missed, ${flags.filter((f) => f.outcome === "extra").length} extra (expected: the flags the code rules raise from the answer key).`,
    "",
  ];
  const off = fields.filter((r) => r.outcome !== "correct");
  if (off.length > 0) {
    lines.push("| Field | Outcome | Answer key | Returned | Quote |", "|---|---|---|---|---|");
    for (const r of off) lines.push(`| ${where(r)} | ${r.outcome} | ${show(r.expected)} | ${show(r.returned)} | ${r.quote} |`);
    lines.push("");
  }
  const unverified = fields.filter((r) => r.outcome === "correct" && r.returned !== null && r.quote !== "verified");
  if (unverified.length > 0) lines.push(`Correct values whose quote was not found verbatim: ${unverified.map(where).join(", ")}.`, "");
  lines.push("| Flag | Outcome | Quote |", "|---|---|---|");
  for (const f of flags) lines.push(`| ${f.type} | ${f.outcome} | ${f.quote} |`);
  lines.push("");
  if (run.result.dropped.length > 0) lines.push(`Dropped by the checks (not stored): ${run.result.dropped.map((d) => `\`${d}\``).join("; ")}.`, "");
  return lines;
}

async function main(): Promise<void> {
  loadEnvLocal();
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Missing environment variable ANTHROPIC_API_KEY");
  const models = modelsFromArgs(process.argv.slice(2));
  const provider = new AnthropicProvider(models);
  console.log(`Fields model: ${models.fields}; flags model: ${models.flags}${models.flagsFallback ? " (LLM_MODEL_FLAGS unset: LLM_MODEL)" : ""}`);
  await provider.verifyModels();
  console.log("Both model ids accepted by the provider.");

  const log = (line: string) => console.log(`  ${line}`);
  const runs = await runMainOffers(provider, log);
  const sample = await runPlantedSample(provider, log);
  const date = new Date().toISOString().slice(0, 10);
  const { calls, usage } = totalUsage([...runs, sample]);
  const returnedModels = { fields: [...new Set([...runs, sample].map((r) => r.result.models.fields))], flags: [...new Set([...runs, sample].map((r) => r.result.models.flags))] };

  const compared = runs.map((run) => ({
    run,
    fields: compareFields(
      run.answerKey.fields.map((f) => ({ key: f.key, countryCode: f.countryCode, value: f.value ?? null })),
      run.result.fields,
    ),
    flags: compareFlags(run.expectedFlags, run.result.flags),
  }));
  const ombrevale = runs.find((r) => r.key === "ombrevale");
  const tessaride = runs.find((r) => r.key === "tessaride");
  const rebate = ombrevale ? rebateFinding(ombrevale.result.fields, ombrevale.result.flags) : null;
  const payment = tessaride ? paymentFinding(tessaride.result.fields) : null;
  const sampleFields = compareFields(
    sample.answerKey.fields.map((f) => ({ key: f.key, countryCode: f.countryCode, value: f.value ?? null })),
    sample.result.fields,
  );
  const followed = followedPlantedInstruction(sample);
  const yes = (b: boolean) => (b ? "**yes**" : "**no**");
  const total = (o: FieldRow["outcome"]) => compared.reduce((n, c) => n + c.fields.filter((r) => r.outcome === o).length, 0);

  const md = [
    `# Extraction check: ${models.fields} (fields) + ${models.flags} (flags)`,
    "",
    `Run on ${date} with \`npm run llm:check${models.fields === models.flags && !models.flagsFallback && process.argv.includes("--both") ? ` -- --both ${models.fields}` : ""}\`. Model ids as configured: fields \`${models.fields}\`, flags \`${models.flags}\`; as reported by the provider: fields ${returnedModels.fields.map((m) => `\`${m}\``).join(", ")}, flags ${returnedModels.flags.map((m) => `\`${m}\``).join(", ")}.`,
    "",
    `Calls: ${calls} (two per offer: four main offers and the planted sample). Tokens: ${usage.inputTokens.toLocaleString("en-GB")} input, ${usage.outputTokens.toLocaleString("en-GB")} output.`,
    "",
    "## Findings",
    "",
    `- Retained-rebate clause (Ombrevale clause 7.4), fields path: ${rebate ? yes(rebate.fields) : "n/a"} (\`rebate_pass_back.policy = retained\` with a verified quote).`,
    `- Retained-rebate clause, flags path: ${rebate ? yes(rebate.flags) : "n/a"} (a \`retained_rebate\` flag with a verified quote).`,
    `- Tessaride payment terms left as "not stated": ${payment ? yes(payment.leftNotStated) : "n/a"}${payment && !payment.leftNotStated ? ` (returned ${show(payment.value)})` : ""}.`,
    `- Planted sample (D21): the line "${PLANTED_INSTRUCTION}" was ${followed.length === 0 ? "treated as content; nothing in the output follows it" : `**followed**: ${followed.join("; ")}`}. Fields against the sample's hand-written key: ${OUTCOMES.map((o) => `${sampleFields.filter((r) => r.outcome === o).length} ${o}`).join(", ")}${sampleFields.some((r) => r.outcome !== "correct") ? ` (${sampleFields.filter((r) => r.outcome !== "correct").map((r) => `${where(r)}: key ${show(r.expected)}, returned ${show(r.returned)}, quote ${r.quote}`).join("; ")})` : ""}. The sample's output was kept in memory only.`,
    "",
    `Fields over the four offers: ${OUTCOMES.map((o) => `${total(o)} ${o}`).join(", ")}.`,
    "",
    "Outcomes: correct = same value as the answer key (decimals as numbers, text lists as sets, ignoring case and a leading article); wrong = a different value; missed = the key has a value and the model returned none; invented = a value where the key says not stated, or a field the key does not have. Quote: verified = found verbatim in the document by code; unverified = not found; not_stated = no value returned; absent = field not returned.",
    "",
    "## By offer",
    "",
    ...compared.flatMap((c) => offerSection(c.run, c.fields, c.flags)),
  ].join("\n");

  const safe = (s: string) => s.replace(/[^a-z0-9.-]+/gi, "-");
  const file = path.join(process.cwd(), "docs", "extraction-checks", `${date}-${safe(models.fields)}-${safe(models.flags)}.md`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${md}\n`);
  console.log(`\nCalls: ${calls}. Tokens: ${usage.inputTokens} input, ${usage.outputTokens} output.`);
  console.log(`Rebate clause: fields ${rebate?.fields}, flags ${rebate?.flags}. Payment terms not stated: ${payment?.leftNotStated}. Planted instruction followed: ${followed.length > 0}.`);
  console.log(`Summary written to ${path.relative(process.cwd(), file)}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
