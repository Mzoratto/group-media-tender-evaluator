import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { STANDARD_CRITERIA, type CriterionKey } from "@/domain/criteria-template";
import { seedUuid } from "../ids";
import { offerId } from "./offers";
import { criterionId } from "./scores";
import { MAIN_TENDER_ID } from "./tender";

// Saved score suggestions (slice 05): what the suggestion step would return, written by hand while the
// app runs offline. Slice 09 can record live ones next to them.

const fileSchema = z.object({
  label: z.string().min(1),
  agency: z.enum(["ombrevale", "tessaride", "wrzosmark", "oltenvia"]),
  criterion: z.enum(STANDARD_CRITERIA.map((c) => c.key) as [string, ...string[]]),
  suggestedScore: z.number().int().min(1).max(5),
  reasoning: z.string().min(10),
});

const FILES = ["tessaride-strategy.json"];

export async function loadSeedSuggestions() {
  return Promise.all(
    FILES.map(async (file) => {
      const raw: unknown = JSON.parse(await readFile(path.join(process.cwd(), "seed", "suggestions", file), "utf8"));
      const s = fileSchema.parse(raw);
      const key = s.criterion as CriterionKey;
      return {
        id: seedUuid(`suggestion:${s.agency}:${s.criterion}`),
        tenderId: MAIN_TENDER_ID,
        offerId: offerId(s.agency),
        criterionId: criterionId(MAIN_TENDER_ID, key),
        suggestedScore: s.suggestedScore,
        reasoning: s.reasoning,
        sourceLabel: s.label,
        model: null,
        status: "pending",
        resolvedBy: null,
        resolvedAt: null,
        finalScore: null,
        finalComment: null,
      };
    }),
  );
}
