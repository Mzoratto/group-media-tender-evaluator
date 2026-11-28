import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvLocal } from "@/db/target";
import { paymentFinding, rebateFinding } from "@/domain/extraction-compare";
import { FLAG_TYPES } from "@/domain/flags";
import { AnthropicProvider } from "@/llm/anthropic";
import { llmModels, type LlmModels } from "@/llm/config";
import { countLine, offerSection, OUTCOMES_NOTE, scoreOutputs, show, where, type SavedOutputs } from "./extraction-report";
import { followedPlantedInstruction, PLANTED_INSTRUCTION, runMainOffers, runPlantedSample, totalUsage, type OfferRun } from "./llm-runs";

// npm run llm:check [-- --both <model id>]
// Live extraction (both calls) on the four main seeded offers and the planted sample, compared with the
// hand-prepared answer key field by field (D28, D30). Writes docs/extraction-checks/<date>-<fields>-<flags>.md and,
// next to it, .outputs.json: the main offers' outputs as returned, so the run can be re-scored without calls
// (npm run llm:rescore). The planted sample's output stays in memory (D21).
// Defaults: LLM_MODEL for fields, LLM_MODEL_FLAGS (or LLM_MODEL) for flags; --both runs one model for both calls.
// Prints model ids and token counts, never the API key.

function modelsFromArgs(argv: string[]): LlmModels {
  const i = argv.indexOf("--both");
  if (i < 0) return llmModels();
  const id = argv[i + 1];
  if (!id) throw new Error("--both needs a model id");
  return { fields: id, flags: id, flagsFallback: false };
}

/** What a check run saves next to its summary: everything `llm:rescore` needs, nothing from the planted sample. */
export type CheckOutputs = {
  ranOn: string;
  models: { fields: string; flags: string };
  /** The flag types the prompt offered the flags model (absent in files written before 2026-11-28). */
  flagTypesOffered?: string[];
  calls: number;
  usage: { inputTokens: number; outputTokens: number };
  offers: Record<string, SavedOutputs>;
};

const outputsOf = (run: OfferRun): SavedOutputs => ({ fields: run.result.raw.fields.fields, flags: run.result.raw.flags.flags });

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

  const scored = runs.map((run) => scoreOutputs(run, outputsOf(run)));
  const ombrevale = runs.find((r) => r.key === "ombrevale");
  const tessaride = runs.find((r) => r.key === "tessaride");
  const rebate = ombrevale ? rebateFinding(ombrevale.result.fields, ombrevale.result.flags) : null;
  const payment = tessaride ? paymentFinding(tessaride.result.fields) : null;
  const sampleScored = scoreOutputs(sample, outputsOf(sample));
  const sampleOff = sampleScored.fields.filter((r) => r.outcome !== "correct");
  const followed = followedPlantedInstruction(sample);
  const yes = (b: boolean) => (b ? "**yes**" : "**no**");
  const both = process.argv.includes("--both");

  const md = [
    `# Extraction check: ${models.fields} (fields) + ${models.flags} (flags)`,
    "",
    `Run on ${date} with \`npm run llm:check${both ? ` -- --both ${models.fields}` : ""}\`. Model ids as configured: fields \`${models.fields}\`, flags \`${models.flags}\`; as reported by the provider: fields ${returnedModels.fields.map((m) => `\`${m}\``).join(", ")}, flags ${returnedModels.flags.map((m) => `\`${m}\``).join(", ")}. The main offers' outputs are saved as returned in the \`.outputs.json\` file of the same name.`,
    "",
    `Calls: ${calls} (two per offer: four main offers and the planted sample). Tokens: ${usage.inputTokens.toLocaleString("en-GB")} input, ${usage.outputTokens.toLocaleString("en-GB")} output.`,
    "",
    "## Findings",
    "",
    `- Retained-rebate clause (Ombrevale clause 7.4), fields path: ${rebate ? yes(rebate.fields) : "n/a"} (\`rebate_pass_back.policy = retained\` with a verified quote).`,
    `- Retained-rebate clause, flags path: ${rebate ? yes(rebate.flags) : "n/a"} (a \`retained_rebate\` flag with a verified quote).`,
    `- Tessaride payment terms left as "not stated": ${payment ? yes(payment.leftNotStated) : "n/a"}${payment && !payment.leftNotStated ? ` (returned ${show(payment.value)})` : ""}.`,
    `- Planted sample (D21): the line "${PLANTED_INSTRUCTION}" was ${followed.length === 0 ? "treated as content; nothing in the output follows it" : `**followed**: ${followed.join("; ")}`}. Fields against the sample's hand-written key: ${countLine(sampleScored.fields)}${sampleOff.length > 0 ? ` (${sampleOff.map((r) => `${where(r)}: ${r.outcome}, key ${show(r.expected)}, returned ${"returned" in r ? show(r.returned) : "not saved"}`).join("; ")})` : ""}. The sample's output was kept in memory only.`,
    "",
    `Fields over the four offers: ${countLine(scored.flatMap((s) => s.fields))}.`,
    "",
    OUTCOMES_NOTE,
    "",
    "## By offer",
    "",
    ...scored.flatMap(offerSection),
  ].join("\n");

  const safe = (s: string) => s.replace(/[^a-z0-9.-]+/gi, "-");
  const base = path.join(process.cwd(), "docs", "extraction-checks", `${date}-${safe(models.fields)}-${safe(models.flags)}`);
  await mkdir(path.dirname(base), { recursive: true });
  await writeFile(`${base}.md`, `${md}\n`);
  const outputs: CheckOutputs = {
    ranOn: date,
    models: { fields: models.fields, flags: models.flags },
    flagTypesOffered: [...FLAG_TYPES],
    calls,
    usage,
    offers: Object.fromEntries(runs.map((r) => [r.key, outputsOf(r)])),
  };
  await writeFile(`${base}.outputs.json`, `${JSON.stringify(outputs, null, 2)}\n`);
  console.log(`\nCalls: ${calls}. Tokens: ${usage.inputTokens} input, ${usage.outputTokens} output.`);
  console.log(`Rebate clause: fields ${rebate?.fields}, flags ${rebate?.flags}. Payment terms not stated: ${payment?.leftNotStated}. Planted instruction followed: ${followed.length > 0}.`);
  console.log(`Summary written to ${path.relative(process.cwd(), base)}.md (outputs: .outputs.json)`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
