import { readFile } from "node:fs/promises";
import path from "node:path";
import { isFieldKey, parseFieldValue } from "@/domain/offer-fields";
import { verifyQuote, type ExtractedDocument } from "@/domain/quote-check";
import { extractText } from "@/extract";
import { readSavedExtraction } from "../extractions/format";
import { seedUuid } from "../ids";
import { agencyId, offerFieldId, offerId, SEED_AGENCIES } from "./offers";
import { offerDocumentSpecs } from "./offer-documents";
import { SAMPLE_AGENCY, SAMPLE_TENDER_ID } from "./sample-tender";
import { MAIN_TENDER_ID } from "./tender";

// Reads every seeded offer's document and saved extraction from disk, runs the same text extraction and
// quote check the app uses, and returns ready-to-insert rows. Review status follows D8.

const SEED_DIR = path.join(process.cwd(), "seed");

/** D8: cost fields and the other verified terms are confirmed by the buyer; these still need a look. */
const LEFT_PENDING = new Set(["proposed_team", "assumptions"]);

export type LoadedOffer = {
  tenderId: string;
  agency: { id: string; name: string; scope: "group" | "local"; homeCountry: string | null };
  offer: { id: string; countries: string[]; receivedDaysAgo: number; extractionLabel: string };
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
};

async function load(args: {
  tenderId: string;
  agency: LoadedOffer["agency"];
  offerId: string;
  countries: string[];
  receivedDaysAgo: number;
  documentPath: string;
  extractionPath: string;
}): Promise<LoadedOffer> {
  const bytes = new Uint8Array(await readFile(args.documentPath));
  const doc = await extractText({ name: path.basename(args.documentPath), bytes });
  const saved = await readSavedExtraction(args.extractionPath);

  const fields = saved.fields.map((f) => {
    if (!isFieldKey(f.key)) throw new Error(`${saved.source}: unknown field key ${f.key}`);
    const value = f.value ?? null;
    if (value !== null) parseFieldValue(f.key, value);
    const verification =
      value === null ? "not_stated" : f.quote !== null && verifyQuote(doc, f.quote, f.location).status === "verified" ? "verified" : "unverified";
    const confirmed = verification === "verified" && !LEFT_PENDING.has(f.key);
    return {
      id: offerFieldId(args.offerId, f.countryCode, f.key),
      countryCode: f.countryCode,
      fieldKey: f.key,
      value,
      extractedValue: value,
      sourceQuote: f.quote,
      sourceLocation: f.location,
      verification,
      reviewStatus: confirmed ? "confirmed" : "pending",
    } as const;
  });

  return {
    tenderId: args.tenderId,
    agency: args.agency,
    offer: { id: args.offerId, countries: args.countries, receivedDaysAgo: args.receivedDaysAgo, extractionLabel: saved.label },
    document: {
      id: seedUuid(`document:${args.offerId}`),
      fileName: path.basename(args.documentPath),
      format: doc.format,
      sha256: doc.sha256,
      textBlocks: doc.blocks,
    },
    fields,
  };
}

export async function loadSeedOffers(): Promise<LoadedOffer[]> {
  const specs = offerDocumentSpecs();
  const main = SEED_AGENCIES.map((a) => {
    const spec = specs.find((s) => s.agencyKey === a.key);
    if (!spec) throw new Error(`No offer document for ${a.key}`);
    return load({
      tenderId: MAIN_TENDER_ID,
      agency: { id: agencyId(a.key), name: a.name, scope: a.scope, homeCountry: a.homeCountry },
      offerId: offerId(a.key),
      countries: a.countries,
      receivedDaysAgo: a.receivedDaysAgo,
      documentPath: path.join(SEED_DIR, "offers", "files", spec.fileName),
      extractionPath: path.join(SEED_DIR, "extractions", "hand-prepared", `${a.key}.json`),
    });
  });
  const sample = load({
    tenderId: SAMPLE_TENDER_ID,
    agency: { id: agencyId(SAMPLE_AGENCY.key), name: SAMPLE_AGENCY.name, scope: SAMPLE_AGENCY.scope, homeCountry: SAMPLE_AGENCY.homeCountry },
    offerId: seedUuid(`offer:${SAMPLE_TENDER_ID}:${SAMPLE_AGENCY.key}`),
    countries: SAMPLE_AGENCY.countries,
    receivedDaysAgo: SAMPLE_AGENCY.receivedDaysAgo,
    documentPath: path.join(SEED_DIR, "samples", "planted-cases.txt"),
    extractionPath: path.join(SEED_DIR, "samples", "planted-cases.extraction.json"),
  });
  return Promise.all([...main, sample]);
}
