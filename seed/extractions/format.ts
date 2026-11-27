import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

// File format of saved extractions. Hand-prepared ones live in seed/extractions/hand-prepared/ and are the
// answer key for the slice 09 extraction check; recorded ones (slice 09) will live in seed/extractions/recorded/.

export const HAND_PREPARED_LABEL = "saved (hand-prepared)";

export const savedExtractionSchema = z.object({
  label: z.string().min(1),
  source: z.string().min(1),
  note: z.string().optional(),
  fields: z.array(
    z.object({
      key: z.string().min(1),
      countryCode: z.string().length(2).nullable(),
      value: z.unknown(),
      quote: z.string().nullable(),
      location: z.string().nullable(),
    }),
  ),
});

export type SavedExtraction = z.infer<typeof savedExtractionSchema>;

export async function readSavedExtraction(file: string): Promise<SavedExtraction> {
  const raw: unknown = JSON.parse(await readFile(file, "utf8"));
  const parsed = savedExtractionSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`${path.basename(file)}: ${parsed.error.message}`);
  return parsed.data;
}
