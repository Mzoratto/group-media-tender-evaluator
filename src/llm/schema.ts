import { z } from "zod";
import { COUNTRY_CODES, type CountryCode } from "@/domain/countries";
import { FLAG_TYPES } from "@/domain/flags";

// What each LLM step must return, sent as a structured output format (JSON schema generated from these by the SDK's
// zod helper, which leaves out keywords the API does not support; the reply is parsed with these schemas again).
// Field values come back as JSON text (valueJson) because their shape depends on the field key; code parses and
// checks them against the field catalogue (src/llm/extraction.ts).

const country = z
  .enum(COUNTRY_CODES as unknown as [CountryCode, ...CountryCode[]])
  .nullable()
  .describe("ISO code of the country this item is for; null for whole-offer items");

export const fieldsOutputSchema = z.object({
  fields: z.array(
    z.object({
      key: z.string().describe("A field key from the catalogue"),
      countryCode: country,
      valueJson: z.string().describe("The value as JSON text in the catalogue's shape for this key, or the text null when the offer does not state it"),
      quote: z.string().nullable().describe("The exact words from the document the value was read from, copied verbatim; null when not stated"),
      location: z.string().nullable().describe("The location tag of the block the quote is in, e.g. 'p. 3' or '¶ 12'"),
    }),
  ),
});
export type FieldsOutput = z.infer<typeof fieldsOutputSchema>;

export const flagsOutputSchema = z.object({
  flags: z.array(
    z.object({
      type: z.enum(FLAG_TYPES),
      countryCode: country,
      quote: z.string().nullable().describe("The exact words from the document that raise this flag, verbatim; null when the flag is about something the offer does not state"),
      location: z.string().nullable(),
      reason: z.string().min(1).describe("One sentence: why this is a flag for the buyer"),
    }),
  ),
});
export type FlagsOutput = z.infer<typeof flagsOutputSchema>;

export const suggestOutputSchema = z.object({
  score: z.number().int().min(1).max(5),
  reasoning: z.string().min(10).max(1000),
});
export type SuggestOutput = z.infer<typeof suggestOutputSchema>;
