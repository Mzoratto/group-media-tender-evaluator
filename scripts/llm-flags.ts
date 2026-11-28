import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadEnvLocal } from "@/db/target";
import { compareFlags } from "@/domain/extraction-compare";
import { FLAG_TYPES } from "@/domain/flags";
import { AnthropicProvider } from "@/llm/anthropic";
import { checkFlags, type ReturnedFlag } from "@/llm/extraction";
import { addUsage, NO_USAGE, type Usage } from "@/llm/provider";
import { prepareMainOffers, TERMS } from "./llm-runs";

// npm run llm:flags -- --model <id> [--runs <n>]
// The flags call only, on the four main seeded offers, n times (D28/D29: comparing flags models). Each run's outputs
// are saved as returned, with the flag types the prompt offered, in docs/extraction-checks/<date>-flags-<model>-run<i>.outputs.json;
// `npm run llm:rescore` compares them with the flags the code rules raise from the answer key. Prints model ids and
// token counts, never the API key.

export type FlagsRunOutputs = {
  ranOn: string;
  kind: "flags-only";
  run: number;
  models: { flags: string };
  /** The flag types the prompt offered the model in this run. */
  flagTypesOffered: string[];
  calls: number;
  usage: Usage;
  offers: Record<string, { flags: ReturnedFlag[] }>;
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
}

async function main(): Promise<void> {
  loadEnvLocal();
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Missing environment variable ANTHROPIC_API_KEY");
  const model = arg("--model");
  if (!model) throw new Error("--model <id> is required");
  const runs = Number(arg("--runs") ?? "1");
  if (!Number.isInteger(runs) || runs < 1 || runs > 5) throw new Error("--runs must be 1 to 5");
  const provider = new AnthropicProvider({ fields: model, flags: model, flagsFallback: false });
  await provider.verifyModels();
  console.log(`Flags model ${model} accepted by the provider; ${runs} run(s) of 4 calls.`);

  const offers = await prepareMainOffers();
  const date = new Date().toISOString().slice(0, 10);
  const safe = model.replace(/[^a-z0-9.-]+/gi, "-");
  let total = { calls: 0, usage: NO_USAGE };
  for (let run = 1; run <= runs; run++) {
    const out: FlagsRunOutputs = { ranOn: date, kind: "flags-only", run, models: { flags: model }, flagTypesOffered: [...FLAG_TYPES], calls: 0, usage: NO_USAGE, offers: {} };
    const line: string[] = [];
    for (const offer of offers) {
      const step = await provider.extractFlags({ blocks: offer.doc.blocks, terms: TERMS });
      out.calls += 1;
      out.usage = addUsage(out.usage, step.usage);
      out.offers[offer.key] = { flags: step.output.flags };
      const rows = compareFlags(offer.expectedFlags, checkFlags(offer.doc, offer.countries, step.output.flags).kept);
      const n = (o: string) => rows.filter((r) => r.outcome === o).length;
      line.push(`${offer.key} ${n("found")}/${n("missed")}/${n("extra")}${rows.some((r) => r.outcome === "extra") ? ` (extra: ${rows.filter((r) => r.outcome === "extra").map((r) => r.type).join(", ")})` : ""}`);
    }
    const file = path.join(process.cwd(), "docs", "extraction-checks", `${date}-flags-${safe}-run${run}.outputs.json`);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `${JSON.stringify(out, null, 2)}\n`);
    console.log(`Run ${run} (found/missed/extra): ${line.join("; ")}. Calls ${out.calls}, tokens ${out.usage.inputTokens} input, ${out.usage.outputTokens} output. Saved ${path.relative(process.cwd(), file)}`);
    total = { calls: total.calls + out.calls, usage: addUsage(total.usage, out.usage) };
  }
  console.log(`\nTotal: ${total.calls} calls, ${total.usage.inputTokens} input and ${total.usage.outputTokens} output tokens.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
