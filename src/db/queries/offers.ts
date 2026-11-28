import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { agencies, fieldComments, offerDocuments, offerFields, offers, users } from "@/db/schema";
import { countryOrder } from "@/domain/countries";
import { COUNTRY_FIELD_ORDER, FIELD_LABELS, GROUP_FIELD_ORDER } from "@/domain/offer-fields";
import type { TextBlock } from "@/domain/quote-check";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReviewField = {
  id: string;
  countryCode: string | null;
  fieldKey: string;
  label: string;
  value: unknown;
  extractedValue: unknown;
  sourceQuote: string | null;
  sourceLocation: string | null;
  verification: "verified" | "unverified" | "not_stated";
  reviewStatus: "pending" | "confirmed" | "corrected";
  reviewedByName: string | null;
  reviewedAt: Date | null;
  correctionReason: string | null;
};

export type OfferSummary = {
  offerId: string;
  agencyName: string;
  agencyScope: "group" | "local";
  countries: string[];
  receivedOn: string;
  extractionLabel: string;
  /**
   * D28: who produced the fields and the flag suggestions. Models are null for hand-prepared data; flagsLabel is
   * null when the offer has no flag suggestions (its flags come from the code rules only).
   */
  provenance: { fieldsModel: string | null; flagsModel: string | null; flagsLabel: string | null };
  needsReview: number;
  fields: ReviewField[];
};

export type OfferReview = OfferSummary & {
  tenderId: string;
  document: { fileName: string; format: string; blocks: TextBlock[] } | null;
};

/** Group-level fields first (in catalogue order), then per country in plan order. */
function fieldOrder(f: { countryCode: string | null; fieldKey: string }): [number, number, number] {
  if (f.countryCode === null) {
    const i = GROUP_FIELD_ORDER.indexOf(f.fieldKey);
    return [0, 0, i === -1 ? 99 : i];
  }
  const i = COUNTRY_FIELD_ORDER.indexOf(f.fieldKey);
  return [1, countryOrder(f.countryCode), i === -1 ? 99 : i];
}

function compareFields(a: ReviewField, b: ReviewField): number {
  const x = fieldOrder(a);
  const y = fieldOrder(b);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

async function loadFields(offerIds: string[]): Promise<(ReviewField & { offerId: string })[]> {
  if (offerIds.length === 0) return [];
  const rows = await db
    .select({ f: offerFields, reviewer: users.name })
    .from(offerFields)
    .leftJoin(users, eq(users.id, offerFields.reviewedBy))
    .where(inArray(offerFields.offerId, offerIds));
  return rows
    .map(({ f, reviewer }) => ({
      offerId: f.offerId,
      id: f.id,
      countryCode: f.countryCode,
      fieldKey: f.fieldKey,
      label: FIELD_LABELS[f.fieldKey] ?? f.fieldKey,
      value: f.value,
      extractedValue: f.extractedValue,
      sourceQuote: f.sourceQuote,
      sourceLocation: f.sourceLocation,
      verification: f.verification as ReviewField["verification"],
      reviewStatus: f.reviewStatus as ReviewField["reviewStatus"],
      reviewedByName: reviewer,
      reviewedAt: f.reviewedAt,
      correctionReason: f.correctionReason,
    }))
    .sort(compareFields);
}

const offerColumns = {
  offerId: offers.id,
  tenderId: offers.tenderId,
  countries: offers.countries,
  receivedOn: offers.receivedOn,
  extractionLabel: offers.extractionLabel,
  fieldsModel: offers.fieldsModel,
  flagsModel: offers.flagsModel,
  flagsLabel: offers.flagsLabel,
  agencyName: agencies.name,
  agencyScope: agencies.scope,
};

function summary(
  o: {
    offerId: string;
    countries: string[];
    receivedOn: string;
    extractionLabel: string;
    fieldsModel: string | null;
    flagsModel: string | null;
    flagsLabel: string | null;
    agencyName: string;
    agencyScope: string;
  },
  fields: ReviewField[],
): OfferSummary {
  return {
    offerId: o.offerId,
    agencyName: o.agencyName,
    agencyScope: o.agencyScope === "local" ? "local" : "group",
    countries: [...o.countries].sort((a, b) => countryOrder(a) - countryOrder(b)),
    receivedOn: o.receivedOn,
    extractionLabel: o.extractionLabel,
    provenance: { fieldsModel: o.fieldsModel, flagsModel: o.flagsModel, flagsLabel: o.flagsLabel },
    needsReview: fields.filter((f) => f.reviewStatus === "pending").length,
    fields,
  };
}

/** All offers of a tender with every extracted field, for the comparison matrix. */
export async function getOfferComparison(tenderId: string): Promise<OfferSummary[]> {
  if (!UUID.test(tenderId)) return [];
  const rows = await db
    .select(offerColumns)
    .from(offers)
    .innerJoin(agencies, eq(agencies.id, offers.agencyId))
    .where(eq(offers.tenderId, tenderId))
    .orderBy(asc(offers.receivedOn), asc(agencies.name));
  const fields = await loadFields(rows.map((r) => r.offerId));
  return rows.map((o) => summary(o, fields.filter((f) => f.offerId === o.offerId)));
}

/** One offer with its document text, for the review screen. Null if it is not an offer of this tender. */
export async function getOfferReview(tenderId: string, offerId: string): Promise<OfferReview | null> {
  if (!UUID.test(tenderId) || !UUID.test(offerId)) return null;
  const [o] = await db
    .select(offerColumns)
    .from(offers)
    .innerJoin(agencies, eq(agencies.id, offers.agencyId))
    .where(and(eq(offers.id, offerId), eq(offers.tenderId, tenderId)));
  if (!o) return null;
  const [fields, [doc]] = await Promise.all([
    loadFields([offerId]),
    db.select().from(offerDocuments).where(eq(offerDocuments.offerId, offerId)),
  ]);
  return {
    ...summary(o, fields),
    tenderId: o.tenderId,
    document: doc ? { fileName: doc.fileName, format: doc.format, blocks: doc.textBlocks as TextBlock[] } : null,
  };
}

export type FieldComment = { id: string; text: string; authorName: string; createdAt: Date };

/** Comments for procurement on one field (after PR #20), oldest first. */
export async function getFieldComments(fieldId: string): Promise<FieldComment[]> {
  if (!UUID.test(fieldId)) return [];
  return db
    .select({ id: fieldComments.id, text: fieldComments.text, authorName: users.name, createdAt: fieldComments.createdAt })
    .from(fieldComments)
    .innerJoin(users, eq(users.id, fieldComments.authorId))
    .where(eq(fieldComments.offerFieldId, fieldId))
    .orderBy(asc(fieldComments.createdAt));
}
