import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { FLAG_TYPES, type FlagType } from "@/domain/flags";
import { matchValue } from "@/domain/extraction-compare";
import type { ExtractedDocument } from "@/domain/quote-check";
import { extractText } from "@/extract";
import { checkFields, checkFlags, decodeReturnedFields, type CheckedFlag } from "@/llm/extraction";
import { readSavedExtraction, type SavedExtraction } from "../extractions/format";
import { seedUuid } from "../ids";
import { COMPLETED_AGENCIES, COMPLETED_TENDER_ID, completedOfferId } from "./completed-tender";
import { agencyId, offerFieldId, offerId, SEED_AGENCIES } from "./offers";
import { offerDocumentSpecs } from "./offer-documents";
import { SAMPLE_AGENCY, SAMPLE_TENDER_ID } from "./sample-tender";
import { MAIN_TENDER_ID } from "./tender";

// Reads every seeded offer's document and saved extraction from disk, runs the same text extraction and checks
// the app uses for live extraction (catalogue, quote check), and returns ready-to-insert rows.
// Main offers use seed/extractions/recorded/<agency>.json when it exists (slice 09), else the hand-prepared file.

const SEED_DIR = path.join(process.cwd(), "seed");

/** D8: cost fields and the other verified terms are confirmed by the buyer; these still need a look. */
const LEFT_PENDING = new Set(["proposed_team", "assumptions"]);

export type SeedFlagSuggestion = CheckedFlag & { id: string };

export type LoadedOffer = {
  tenderId: string;
  agency: { id: string; name: string; scope: "group" | "local"; homeCountry: string | null };
  offer: {
    id: string;
    countries: string[];
    receivedDaysAgo: number;
    extractionLabel: string;
    fieldsModel: string | null;
    flagsModel: string | null;
    flagsLabel: string | null;
  };
  document: { id: string; fileName: string; format: ExtractedDocument["format"]; sha256: string; textBlocks: ExtractedDocument["blocks"] };
  fields: {
    id: string;
    countryCode: string | null;
    fieldKey: string;
    value: unknown;
    extractedValue: unknown;
    sourceQuote: string | null;
    sourceLocation: string | null;
    verification: "verified" | "unverified" | "not_stated";
    reviewStatus: "pending" | "confirmed";
  }[];
  flagSuggestions: SeedFlagSuggestion[];
};

type Source = { file: string; kind: "hand-prepared" | "recorded" | "sample" | "hand-written" };

async function load(args: {
  tenderId: string;
  agency: LoadedOffer["agency"];
  offerId: string;
  countries: string[];
  receivedDaysAgo: number;
  documentPath: string;
  source: Source;
  /** For recordings: the hand-prepared answer key, to decide what the buyer has already confirmed. */
  answerKey: SavedExtraction | null;
  /** A finished tender: the buyer has confirmed every field, the ones D8 leaves pending included. */
  confirmAll?: boolean;
}): Promise<LoadedOffer> {
  const bytes = new Uint8Array(await readFile(args.documentPath));
  const doc = await extractText({ name: path.basename(args.documentPath), bytes });
  const saved = await readSavedExtraction(args.source.file);

  const decoded = decodeReturnedFields(saved.fields);
  const checked = checkFields(doc, args.countries, decoded.fields);
  const dropped = [...decoded.dropped, ...checked.dropped];
  // Hand-written files must fit the catalogue exactly; a recording keeps what the model returned and the seed
  // leaves out what does not fit (the extraction check lists it).
  if (args.source.kind !== "recorded" && dropped.length > 0) throw new Error(`${saved.source}: ${dropped.join("; ")}`);

  const keyValue = (key: string, country: string | null): unknown =>
    args.answerKey?.fields.find((f) => f.key === key && f.countryCode === country)?.value ?? null;
  const fields = checked.fields.map((f) => {
    // D8 stands for the buyer's review: for a recording, only what the buyer would have confirmed unchanged
    // (verified, and the answer key's value up to formatting: "media planner" for "Media planner") is confirmed;
    // a different value waits for a person.
    const agreesWithKey = args.source.kind !== "recorded" || (f.value !== null && matchValue(keyValue(f.key, f.countryCode), f.value).outcome !== "wrong");
    const confirmed = f.verification === "verified" && (args.confirmAll === true || !LEFT_PENDING.has(f.key)) && agreesWithKey;
    return {
      id: offerFieldId(args.offerId, f.countryCode, f.key),
      countryCode: f.countryCode,
      fieldKey: f.key,
      value: f.value,
      extractedValue: f.value,
      sourceQuote: f.quote,
      sourceLocation: f.location,
      verification: f.verification,
      reviewStatus: confirmed ? "confirmed" : "pending",
    } as const;
  });

  const flags = (saved.flags ?? []).filter((f): f is typeof f & { type: FlagType } => (FLAG_TYPES as readonly string[]).includes(f.type));
  const checkedFlags = checkFlags(doc, args.countries, flags);
  const flagSuggestions = checkedFlags.kept.map((f, i) => ({ ...f, id: seedUuid(`flag-suggestion:${args.offerId}:${i}:${f.type}:${f.countryCode ?? "group"}`) }));

  return {
    tenderId: args.tenderId,
    agency: args.agency,
    offer: {
      id: args.offerId,
      countries: args.countries,
      receivedDaysAgo: args.receivedDaysAgo,
      extractionLabel: saved.label,
      fieldsModel: saved.fieldsModel ?? null,
      flagsModel: saved.flags ? (saved.flagsModel ?? null) : null,
      flagsLabel: saved.flags ? (saved.flagsLabel ?? saved.label) : null,
    },
    document: {
      id: seedUuid(`document:${args.offerId}`),
      fileName: path.basename(args.documentPath),
      format: doc.format,
      sha256: doc.sha256,
      textBlocks: doc.blocks,
    },
    fields,
    flagSuggestions,
  };
}

/** The recorded extraction of a main offer if one has been committed, else the hand-prepared answer key. */
export function extractionSource(agencyKey: string): Source {
  const recorded = path.join(SEED_DIR, "extractions", "recorded", `${agencyKey}.json`);
  if (existsSync(recorded)) return { file: recorded, kind: "recorded" };
  return { file: path.join(SEED_DIR, "extractions", "hand-prepared", `${agencyKey}.json`), kind: "hand-prepared" };
}

export async function loadSeedOffers(): Promise<LoadedOffer[]> {
  const specs = offerDocumentSpecs();
  const main = SEED_AGENCIES.map(async (a) => {
    const spec = specs.find((s) => s.agencyKey === a.key);
    if (!spec) throw new Error(`No offer document for ${a.key}`);
    const source = extractionSource(a.key);
    return load({
      tenderId: MAIN_TENDER_ID,
      agency: { id: agencyId(a.key), name: a.name, scope: a.scope, homeCountry: a.homeCountry },
      offerId: offerId(a.key),
      countries: a.countries,
      receivedDaysAgo: a.receivedDaysAgo,
      documentPath: path.join(SEED_DIR, "offers", "files", spec.fileName),
      source,
      answerKey: source.kind === "recorded" ? await readSavedExtraction(path.join(SEED_DIR, "extractions", "hand-prepared", `${a.key}.json`)) : null,
    });
  });
  const sample = load({
    tenderId: SAMPLE_TENDER_ID,
    agency: { id: agencyId(SAMPLE_AGENCY.key), name: SAMPLE_AGENCY.name, scope: SAMPLE_AGENCY.scope, homeCountry: SAMPLE_AGENCY.homeCountry },
    offerId: seedUuid(`offer:${SAMPLE_TENDER_ID}:${SAMPLE_AGENCY.key}`),
    countries: SAMPLE_AGENCY.countries,
    receivedDaysAgo: SAMPLE_AGENCY.receivedDaysAgo,
    documentPath: path.join(SEED_DIR, "samples", "planted-cases.txt"),
    source: { file: path.join(SEED_DIR, "samples", "planted-cases.extraction.json"), kind: "sample" },
    answerKey: null,
  });
  // The completed tender (owner, after PR #21): two hand-written offers, every field confirmed.
  const completed = COMPLETED_AGENCIES.map((a) =>
    load({
      tenderId: COMPLETED_TENDER_ID,
      agency: { id: agencyId(a.key), name: a.name, scope: a.scope, homeCountry: a.homeCountry },
      offerId: completedOfferId(a.key),
      countries: ["SK", "HR"],
      receivedDaysAgo: a.receivedDaysAgo,
      documentPath: path.join(SEED_DIR, "completed", `${a.key}.txt`),
      source: { file: path.join(SEED_DIR, "completed", `${a.key}.extraction.json`), kind: "hand-written" },
      answerKey: null,
      confirmAll: true,
    }),
  );
  return Promise.all([...main, sample, ...completed]);
}
