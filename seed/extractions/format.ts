import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

// File format of saved extractions.
// - hand-prepared/: written by hand; the answer key for the extraction check (D30), never overwritten.
// - recorded/: written by `npm run llm:record`, exactly as the models returned it, never edited by hand (D6, D28).
// - seed/samples/: the planted-cases sample (D21), hand-written and never re-recorded.

export const HAND_PREPARED_LABEL = "saved (hand-prepared)";

/** Hand-written files carry `value`; recordings keep the model's `valueJson` text exactly as returned. */
const fieldEntry = z.object({
  key: z.string().min(1),
  countryCode: z.string().length(2).nullable(),
  value: z.unknown().optional(),
  valueJson: z.string().optional(),
  quote: z.string().nullable(),
  location: z.string().nullable(),
});

const flagEntry = z.object({
  type: z.string().min(1),
  countryCode: z.string().length(2).nullable(),
  quote: z.string().nullable(),
  location: z.string().nullable(),
  reason: z.string().min(1),
});

const usage = z.object({ inputTokens: z.number().int(), outputTokens: z.number().int() });

export const savedExtractionSchema = z.object({
  /** How the fields are labelled on screen. */
  label: z.string().min(1),
  source: z.string().min(1),
  note: z.string().optional(),
  /** Recorded files: the models that produced fields and flags, and the date. */
  fieldsModel: z.string().optional(),
  flagsModel: z.string().optional(),
  recordedOn: z.string().optional(),
  usage: z.object({ fields: usage, flags: usage }).optional(),
  fields: z.array(fieldEntry),
  /** How the flag suggestions are labelled on screen; absent when the file has no flags. */
  flagsLabel: z.string().optional(),
  flags: z.array(flagEntry).optional(),
});

export type SavedExtraction = z.infer<typeof savedExtractionSchema>;

export async function readSavedExtraction(file: string): Promise<SavedExtraction> {
  const raw: unknown = JSON.parse(await readFile(file, "utf8"));
  const parsed = savedExtractionSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`${path.basename(file)}: ${parsed.error.message}`);
  return parsed.data;
}

/** The labels shown on screen for a recording (D28). */
export const recordedLabel = (model: string, date: string): string => `saved (recorded from ${model} on ${date})`;
