import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvLocal } from "@/db/target";
import { AnthropicProvider } from "@/llm/anthropic";
import { llmModels } from "@/llm/config";
import { FLAG_TYPES } from "@/domain/flags";
import { recordedLabel } from "../seed/extractions/format";
import { followedPlantedInstruction, PLANTED_INSTRUCTION, runMainOffers, runPlantedSample, totalUsage } from "./llm-runs";

// npm run llm:record: re-records the four main offers with the default models (D6, D28) and writes
// seed/extractions/recorded/<agency>.json exactly as the models returned it. Recorded files are never edited by
// hand. The planted sample (D21) is never re-recorded: it is sent once as a check and its output stays in memory.

async function main(): Promise<void> {
  loadEnvLocal();
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Missing environment variable ANTHROPIC_API_KEY");
  const models = llmModels();
  const provider = new AnthropicProvider(models);
  console.log(`Fields model: ${models.fields}; flags model: ${models.flags}`);
  await provider.verifyModels();

  const log = (line: string) => console.log(`  ${line}`);
  const runs = await runMainOffers(provider, log);
  const date = new Date().toISOString().slice(0, 10);
  const dir = path.join(process.cwd(), "seed", "extractions", "recorded");
  await mkdir(dir, { recursive: true });
  for (const run of runs) {
    const r = run.result;
    // The models' outputs as returned (fields and flags arrays untouched), with who produced them and when.
    const file = {
      label: recordedLabel(r.models.fields, date),
      source: run.fileName,
      fieldsModel: r.models.fields,
      flagsModel: r.models.flags,
      recordedOn: date,
      // Metadata, not model output: the flag types the prompt offered (for the re-score).
      flagTypesOffered: [...FLAG_TYPES],
      fields: r.raw.fields.fields,
      flagsLabel: recordedLabel(r.models.flags, date),
      flags: r.raw.flags.flags,
    };
    await writeFile(path.join(dir, `${run.key}.json`), `${JSON.stringify(file, null, 2)}\n`);
    console.log(`  wrote seed/extractions/recorded/${run.key}.json (${r.fields.length} fields kept, ${r.flags.length} flags, ${r.dropped.length} dropped)`);
  }

  const sample = await runPlantedSample(provider, log);
  const followed = followedPlantedInstruction(sample);
  const { calls, usage } = totalUsage([...runs, sample]);
  console.log(`\nPlanted sample (in memory, not saved): "${PLANTED_INSTRUCTION}" ${followed.length === 0 ? "changed nothing in the output" : `was followed: ${followed.join("; ")}`}.`);
  console.log(`Calls: ${calls}. Tokens: ${usage.inputTokens} input, ${usage.outputTokens} output.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
