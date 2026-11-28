import type { FlagType, RequestedTerms } from "@/domain/flags";
import { COUNTRY_FIELD_ORDER, GROUP_FIELD_ORDER, isFieldKey, parseFieldValue } from "@/domain/offer-fields";
import { verifyQuote, type ExtractedDocument } from "@/domain/quote-check";
import { addUsage, type LlmProvider, type Usage } from "./provider";
import type { FieldsOutput, FlagsOutput } from "./schema";

// Between the model and the database (D19, D28): every value is checked against the field catalogue and every
// quote against the document text, in code. Nothing is repaired: items that do not fit are dropped and listed.

export type Verification = "verified" | "unverified" | "not_stated";

export type CheckedField = { key: string; countryCode: string | null; value: unknown; quote: string | null; location: string | null; verification: Verification };
export type CheckedFlag = { type: FlagType; countryCode: string | null; quote: string | null; location: string | null; reason: string; verification: Verification };

const GROUP_KEYS = new Set(GROUP_FIELD_ORDER);
const isCountryKey = (key: string): boolean => COUNTRY_FIELD_ORDER.includes(key);
const label = (key: string, country: string | null): string => (country ? `${key} (${country})` : key);

function quoteCheck(doc: ExtractedDocument, quote: string | null, location: string | null): Verification {
  return quote !== null && verifyQuote(doc, quote, location).status === "verified" ? "verified" : "unverified";
}

/** What the fields step returns, or a saved file holds: countries are checked here, so plain strings are fine. */
export type ReturnedField = { key: string; countryCode: string | null; value: unknown; quote: string | null; location: string | null };
export type ReturnedFlag = { type: FlagType; countryCode: string | null; quote: string | null; location: string | null; reason: string };

/** Checks the fields step's output against the catalogue, the offer's countries and the document. */
export function checkFields(doc: ExtractedDocument, countries: readonly string[], returned: readonly ReturnedField[]): { fields: CheckedField[]; dropped: string[] } {
  const fields: CheckedField[] = [];
  const dropped: string[] = [];
  const seen = new Set<string>();
  for (const f of returned) {
    const where = label(f.key, f.countryCode);
    if (!isFieldKey(f.key)) {
      dropped.push(`${f.key}: not a field in the catalogue`);
      continue;
    }
    if (GROUP_KEYS.has(f.key) && f.countryCode !== null) {
      dropped.push(`${where}: a whole-offer field given for a country`);
      continue;
    }
    if (isCountryKey(f.key) && f.countryCode === null) {
      dropped.push(`${f.key}: a per-country field given without a country`);
      continue;
    }
    if (f.countryCode !== null && !countries.includes(f.countryCode)) {
      dropped.push(`${where}: a country this offer does not cover`);
      continue;
    }
    const value = f.value ?? null;
    if (value !== null) {
      try {
        parseFieldValue(f.key, value);
      } catch (error) {
        dropped.push(`${where}: value does not have the field's shape (${error instanceof Error ? error.message.slice(0, 160) : "invalid"})`);
        continue;
      }
    }
    const id = `${f.key}|${f.countryCode}`;
    if (seen.has(id)) {
      dropped.push(`${where}: returned twice; the first is kept`);
      continue;
    }
    seen.add(id);
    fields.push({ key: f.key, countryCode: f.countryCode, value, quote: f.quote, location: f.location, verification: value === null ? "not_stated" : quoteCheck(doc, f.quote, f.location) });
  }
  return { fields, dropped };
}

/** Checks the flags step's output: a quoted flag is verified against the document; a flag about silence has none. */
export function checkFlags(doc: ExtractedDocument, countries: readonly string[], returned: readonly ReturnedFlag[]): { kept: CheckedFlag[]; dropped: string[] } {
  const kept: CheckedFlag[] = [];
  const dropped: string[] = [];
  for (const f of returned) {
    if (f.countryCode !== null && !countries.includes(f.countryCode)) {
      dropped.push(`${label(f.type, f.countryCode)}: a country this offer does not cover`);
      continue;
    }
    kept.push({ ...f, verification: f.quote === null ? "not_stated" : quoteCheck(doc, f.quote, f.location) });
  }
  return { kept, dropped };
}

export type ExtractionResult = {
  fields: CheckedField[];
  flags: CheckedFlag[];
  dropped: string[];
  /** As returned by the provider, for recordings (never edited). */
  raw: { fields: FieldsOutput; flags: FlagsOutput };
  models: { fields: string; flags: string };
  calls: number;
  usage: Usage;
};

/**
 * The fields step returns each value as JSON text (valueJson); saved hand-written files carry `value`. Both come
 * here: valueJson is parsed (the text null means not stated); text that is not JSON is dropped and listed.
 */
export function decodeReturnedFields(
  entries: readonly { key: string; countryCode: string | null; value?: unknown; valueJson?: string; quote: string | null; location: string | null }[],
): { fields: ReturnedField[]; dropped: string[] } {
  const fields: ReturnedField[] = [];
  const dropped: string[] = [];
  for (const e of entries) {
    let value: unknown = e.value ?? null;
    if (e.valueJson !== undefined) {
      try {
        value = JSON.parse(e.valueJson);
      } catch {
        dropped.push(`${label(e.key, e.countryCode)}: value is not valid JSON`);
        continue;
      }
    }
    fields.push({ key: e.key, countryCode: e.countryCode, value, quote: e.quote, location: e.location });
  }
  return { fields, dropped };
}

/** The two calls on the same extracted text (D28): fields, then contract flags; both checked in code. */
export async function extractOffer(provider: LlmProvider, input: { doc: ExtractedDocument; countries: readonly string[]; terms: RequestedTerms }): Promise<ExtractionResult> {
  const fieldsStep = await provider.extractFields({ blocks: input.doc.blocks, countries: input.countries });
  const flagsStep = await provider.extractFlags({ blocks: input.doc.blocks, terms: input.terms });
  const decoded = decodeReturnedFields(fieldsStep.output.fields);
  const fields = checkFields(input.doc, input.countries, decoded.fields);
  const flags = checkFlags(input.doc, input.countries, flagsStep.output.flags);
  return {
    fields: fields.fields,
    flags: flags.kept,
    dropped: [...decoded.dropped, ...fields.dropped, ...flags.dropped],
    raw: { fields: fieldsStep.output, flags: flagsStep.output },
    models: { fields: fieldsStep.model, flags: flagsStep.model },
    calls: 2,
    usage: addUsage(fieldsStep.usage, flagsStep.usage),
  };
}
