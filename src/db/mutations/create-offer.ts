import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges, type Actor } from "@/db/audit";
import { agencies, offerDocuments, offerFields, offerFlagSuggestions, offers, tenderCountries, tenders } from "@/db/schema";
import { countryName, countryOrder } from "@/domain/countries";
import type { ExtractedDocument, TextBlock } from "@/domain/quote-check";
import type { ExtractionResult } from "@/llm/extraction";

// A live extraction becomes an offer (slice 09, D28/D29). Everything the models returned lands as pending: fields
// for a person to confirm or correct, flags as suggestions to confirm or dismiss. Nothing lands as confirmed.

export type NewAgency = { name: string; scope: "group" | "local"; homeCountry: string | null };

export type CreateOfferInput = {
  tenderId: string;
  agency: { kind: "existing"; id: string } | ({ kind: "new" } & NewAgency);
  /** Countries the offer covers: a subset of the tender's; a local agency covers exactly its home country. */
  countries: string[];
  /** YYYY-MM-DD. */
  receivedOn: string;
  source: "upload" | "paste";
  document: { fileName: string; format: ExtractedDocument["format"]; sha256: string; blocks: TextBlock[] };
};

export type CreatedOffer = {
  offerId: string;
  agencyName: string;
  counts: { fields: number; verified: number; unverified: number; notStated: number; flagSuggestions: number; dropped: number };
};

/** The label shown beside live data: `live: <model> on <YYYY-MM-DD>`. */
export const liveLabel = (model: string, day: string): string => `live: ${model} on ${day}`;

const AGENCY_NAME_MAX = 80;

/** Drizzle wraps the pg error; its `cause` chain carries the code and the constraint name. */
function isUniqueViolation(error: unknown, constraint: string): boolean {
  let e: unknown = error;
  while (e && typeof e === "object") {
    if ("code" in e && e.code === "23505" && "constraint" in e && e.constraint === constraint) return true;
    e = "cause" in e ? e.cause : null;
  }
  return false;
}

async function resolveAgency(input: OfferTargetInput, tenderCodes: string[]): Promise<{ id: string | null; agency: NewAgency }> {
  if (input.agency.kind === "existing") {
    const [row] = await db.select().from(agencies).where(eq(agencies.id, input.agency.id));
    if (!row) throw new Error("That agency does not exist. Choose an agency from the list or add a new one.");
    return { id: row.id, agency: { name: row.name, scope: row.scope === "local" ? "local" : "group", homeCountry: row.homeCountry } };
  }
  const name = input.agency.name.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > AGENCY_NAME_MAX) throw new Error(`Enter the agency's name (2 to ${AGENCY_NAME_MAX} characters).`);
  if (input.agency.scope !== "group" && input.agency.scope !== "local") throw new Error("Choose whether the agency is a group network or a local agency.");
  const homeCountry = input.agency.homeCountry || null;
  if (input.agency.scope === "local" && (!homeCountry || !tenderCodes.includes(homeCountry))) {
    throw new Error("Choose the local agency's home country (one of this tender's countries).");
  }
  if (homeCountry !== null && !tenderCodes.includes(homeCountry)) throw new Error("The home country must be one of this tender's countries.");
  const [taken] = await db.select({ id: agencies.id }).from(agencies).where(eq(agencies.name, name));
  if (taken) throw new Error(`An agency named "${name}" already exists. Choose it from the list instead.`);
  return { id: null, agency: { name, scope: input.agency.scope, homeCountry } };
}

export type OfferTargetInput = Pick<CreateOfferInput, "tenderId" | "agency" | "countries">;
export type OfferTarget = { agencyId: string | null; agency: NewAgency; countries: string[] };

/**
 * Who the offer is from and which countries it covers, checked before any LLM call is spent: the countries are
 * the tender's, a local agency covers its home country only, and an agency has at most one offer per tender.
 */
export async function checkOfferTarget(input: OfferTargetInput): Promise<OfferTarget> {
  const tenderCodes = (await db.select({ code: tenderCountries.countryCode }).from(tenderCountries).where(eq(tenderCountries.tenderId, input.tenderId))).map(
    (r) => r.code,
  );
  if (tenderCodes.length === 0) throw new Error("This tender does not exist.");
  const { id: agencyId, agency } = await resolveAgency(input, tenderCodes);

  const countries = [...new Set(input.countries)].sort((a, b) => countryOrder(a) - countryOrder(b));
  if (countries.length === 0) throw new Error("Choose at least one country the offer covers.");
  const outside = countries.filter((c) => !tenderCodes.includes(c));
  if (outside.length > 0) throw new Error(`This tender does not cover ${outside.map(countryName).join(", ")}.`);
  if (agency.scope === "local" && (countries.length !== 1 || countries[0] !== agency.homeCountry)) {
    throw new Error(`A local agency covers its home country only (${agency.homeCountry ? countryName(agency.homeCountry) : "not set"}).`);
  }
  if (agencyId) {
    const [already] = await db
      .select({ id: offers.id })
      .from(offers)
      .where(and(eq(offers.tenderId, input.tenderId), eq(offers.agencyId, agencyId)));
    if (already) throw new Error(oneOfferPerTender(agency.name));
  }
  return { agencyId, agency, countries };
}

const oneOfferPerTender = (name: string): string => `${name} already has an offer in this tender. An agency may submit one offer per tender.`;

export type AgencyChoice = { id: string; name: string; scope: "group" | "local"; homeCountry: string | null; hasOffer: boolean };

/**
 * The agencies of this tender's market: group networks and local agencies based in one of its countries. Agencies
 * known only from sample tenders are left out of real tenders (D22). `hasOffer`: already has one in this tender.
 */
export async function getAgencyChoices(tenderId: string): Promise<AgencyChoice[]> {
  const [codes, [tender], rows] = await Promise.all([
    db.select({ code: tenderCountries.countryCode }).from(tenderCountries).where(eq(tenderCountries.tenderId, tenderId)),
    db.select({ isSample: tenders.isSample }).from(tenders).where(eq(tenders.id, tenderId)),
    db
      .select({ agency: agencies, tenderId: offers.tenderId, isSample: tenders.isSample })
      .from(agencies)
      .leftJoin(offers, eq(offers.agencyId, agencies.id))
      .leftJoin(tenders, eq(tenders.id, offers.tenderId)),
  ]);
  const tenderCodes = codes.map((c) => c.code);
  const thisIsSample = tender?.isSample === true;
  const byId = new Map<string, AgencyChoice>();
  // Agencies with an offer (or none at all) outside sample tenders; the rest are known only from samples.
  const notOnlySample = new Set<string>();
  for (const r of rows) {
    const a = r.agency;
    if (a.scope === "local" && (!a.homeCountry || !tenderCodes.includes(a.homeCountry))) continue;
    const choice = byId.get(a.id) ?? {
      id: a.id,
      name: a.name,
      scope: a.scope === "local" ? ("local" as const) : ("group" as const),
      homeCountry: a.homeCountry,
      hasOffer: false,
    };
    if (r.tenderId === tenderId) choice.hasOffer = true;
    if (r.isSample !== true) notOnlySample.add(a.id);
    byId.set(a.id, choice);
  }
  return [...byId.values()]
    .filter((c) => thisIsSample || c.hasOffer || notOnlySample.has(c.id))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/**
 * Creates the agency (if new), the offer, its document text, every checked field (pending) and every checked flag
 * as a pending suggestion, in one transaction, with one audit row. Throws with a user-facing message.
 */
export async function createOfferFromExtraction(input: CreateOfferInput, extraction: ExtractionResult, actor: Actor): Promise<CreatedOffer> {
  const { agencyId: existingId, agency, countries } = await checkOfferTarget(input);
  // Items for countries outside the offer were dropped by the extraction check; this guards a mismatched call.
  const stray = [...extraction.fields, ...extraction.flags].find((x) => x.countryCode !== null && !countries.includes(x.countryCode));
  if (stray) throw new Error(`The extraction has an item for ${stray.countryCode}, which this offer does not cover.`);

  const fieldsLabel = liveLabel(extraction.models.fields, input.receivedOn);
  const flagsLabel = liveLabel(extraction.models.flags, input.receivedOn);
  const counts: CreatedOffer["counts"] = {
    fields: extraction.fields.length,
    verified: extraction.fields.filter((f) => f.verification === "verified").length,
    unverified: extraction.fields.filter((f) => f.verification === "unverified").length,
    notStated: extraction.fields.filter((f) => f.verification === "not_stated").length,
    flagSuggestions: extraction.flags.length,
    dropped: extraction.dropped.length,
  };

  try {
    return await db.transaction(async (tx) => {
      const agencyId =
        existingId ??
        (await tx.insert(agencies).values(agency).returning({ id: agencies.id }))[0].id;
      const [offer] = await tx
        .insert(offers)
        .values({
          tenderId: input.tenderId,
          agencyId,
          countries,
          receivedOn: input.receivedOn,
          extractionLabel: fieldsLabel,
          fieldsModel: extraction.models.fields,
          flagsModel: extraction.models.flags,
          flagsLabel,
          source: input.source,
        })
        .returning({ id: offers.id });
      await tx.insert(offerDocuments).values({
        offerId: offer.id,
        fileName: input.document.fileName,
        format: input.document.format,
        sha256: input.document.sha256,
        textBlocks: input.document.blocks,
      });
      if (extraction.fields.length > 0) {
        await tx.insert(offerFields).values(
          extraction.fields.map((f) => ({
            offerId: offer.id,
            countryCode: f.countryCode,
            fieldKey: f.key,
            value: f.value,
            extractedValue: f.value,
            sourceQuote: f.quote,
            sourceLocation: f.location,
            verification: f.verification,
            reviewStatus: "pending",
          })),
        );
      }
      if (extraction.flags.length > 0) {
        await tx.insert(offerFlagSuggestions).values(
          extraction.flags.map((f) => ({
            tenderId: input.tenderId,
            offerId: offer.id,
            type: f.type,
            countryCode: f.countryCode,
            quote: f.quote,
            location: f.location,
            verification: f.verification,
            reason: f.reason,
            model: extraction.models.flags,
            sourceLabel: flagsLabel,
            status: "pending",
          })),
        );
      }
      await recordChanges(tx, actor, [
        {
          tenderId: input.tenderId,
          entity: "offer",
          entityId: offer.id,
          field: "created",
          oldValue: null,
          newValue: { ...counts, source: input.source, fieldsModel: extraction.models.fields, flagsModel: extraction.models.flags },
          note: `Live extraction${existingId ? "" : `; new ${agency.scope} agency ${agency.name}`}; every field and flag suggestion pending review`,
        },
      ]);
      return { offerId: offer.id, agencyName: agency.name, counts };
    });
  } catch (error) {
    if (isUniqueViolation(error, "offers_tender_agency_unique")) {
      throw new Error(oneOfferPerTender(agency.name));
    }
    if (isUniqueViolation(error, "agencies_name_unique")) throw new Error(`An agency named "${agency.name}" already exists. Choose it from the list instead.`);
    throw error;
  }
}
