import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { agencies, clarificationRecipients, clarifications, offerFields, offers, users } from "@/db/schema";
import { clarificationRefs, suggestedQuestion, type ClarificationKind, type ClarificationTopic } from "@/domain/clarifications";

// The clarifications log (slice 12): entries with their reference (C-01, …), names and recipients.

const UUID = /^[0-9a-f-]{36}$/i;

export type ClarificationEntry = {
  id: string;
  ref: string;
  kind: ClarificationKind;
  topic: ClarificationTopic;
  question: string;
  askedOn: string;
  /** request_to_bidder: the bidder asked. bidder_question: the bidder who asked (stored, never returned here). */
  offerId: string | null;
  /** The bidder asked, for a request. Always null for a bidder question: its asker never shows. */
  agencyName: string | null;
  /** The countries the offer covers (for the country view); empty without an offer. */
  offerCountries: string[];
  fieldKey: string | null;
  countryCode: string | null;
  answer: string | null;
  answeredOn: string | null;
  answeredByName: string | null;
  createdByName: string;
  recipients: { offerId: string; sentOn: string }[];
};

/** Every entry's reference, offer, field and country: for the memo's open-question links and figure sources. */
export type ClarificationRef = { id: string; ref: string; kind: string; offerId: string | null; fieldKey: string | null; countryCode: string | null };

export async function getClarificationRefs(tenderId: string): Promise<ClarificationRef[]> {
  if (!UUID.test(tenderId)) return [];
  const rows = await db
    .select({ id: clarifications.id, kind: clarifications.kind, askedOn: clarifications.askedOn, createdAt: clarifications.createdAt, offerId: clarifications.offerId, fieldKey: clarifications.fieldKey, countryCode: clarifications.countryCode })
    .from(clarifications)
    .where(eq(clarifications.tenderId, tenderId));
  const refs = clarificationRefs(rows);
  return rows.map((r) => ({ id: r.id, ref: refs.get(r.id) ?? "", kind: r.kind, offerId: r.offerId, fieldKey: r.fieldKey, countryCode: r.countryCode })).sort((a, b) => a.ref.localeCompare(b.ref, "en", { numeric: true }));
}

/** The log, in reference order. */
export async function getClarificationLog(tenderId: string): Promise<ClarificationEntry[]> {
  if (!UUID.test(tenderId)) return [];
  const answerer = alias(users, "answerer");
  const creator = alias(users, "creator");
  const [rows, recipients] = await Promise.all([
    db
      .select({
        c: clarifications,
        agencyName: agencies.name,
        offerCountries: offers.countries,
        answeredByName: answerer.name,
        createdByName: creator.name,
      })
      .from(clarifications)
      .leftJoin(offers, eq(offers.id, clarifications.offerId))
      .leftJoin(agencies, eq(agencies.id, offers.agencyId))
      .leftJoin(answerer, eq(answerer.id, clarifications.answeredBy))
      .innerJoin(creator, eq(creator.id, clarifications.createdBy))
      .where(eq(clarifications.tenderId, tenderId)),
    db
      .select({ clarificationId: clarificationRecipients.clarificationId, offerId: clarificationRecipients.offerId, sentOn: clarificationRecipients.sentOn })
      .from(clarificationRecipients)
      .innerJoin(clarifications, eq(clarifications.id, clarificationRecipients.clarificationId))
      .where(eq(clarifications.tenderId, tenderId))
      .orderBy(asc(clarificationRecipients.sentOn)),
  ]);
  const refs = clarificationRefs(rows.map((r) => r.c));
  return rows
    .map(({ c, agencyName, offerCountries, answeredByName, createdByName }) => ({
      id: c.id,
      ref: refs.get(c.id) ?? "",
      kind: c.kind as ClarificationKind,
      topic: c.topic as ClarificationTopic,
      question: c.question,
      askedOn: c.askedOn,
      offerId: c.offerId,
      agencyName: c.kind === "request_to_bidder" ? agencyName : null,
      offerCountries: offerCountries ?? [],
      fieldKey: c.fieldKey,
      countryCode: c.countryCode,
      answer: c.answer,
      answeredOn: c.answeredOn,
      answeredByName,
      createdByName,
      recipients: recipients.filter((r) => r.clarificationId === c.id).map((r) => ({ offerId: r.offerId, sentOn: r.sentOn })),
    }))
    .sort((a, b) => a.ref.localeCompare(b.ref, "en", { numeric: true }));
}

/** How many entries the log holds and how many still wait for an answer or a reply. */
export async function getClarificationCounts(tenderId: string): Promise<{ total: number; unanswered: number }> {
  if (!UUID.test(tenderId)) return { total: 0, unanswered: 0 };
  const [row] = await db
    .select({ total: sql<number>`count(*)::int`, unanswered: sql<number>`(count(*) filter (where ${clarifications.answer} is null))::int` })
    .from(clarifications)
    .where(eq(clarifications.tenderId, tenderId));
  return { total: row?.total ?? 0, unanswered: row?.unanswered ?? 0 };
}

export type AskPrefill = { offerFieldId: string; offerId: string; agencyName: string; fieldKey: string; countryCode: string | null; question: string };

/**
 * `?ask=<offerFieldId>`: the request form prefilled for a field the offer does not state (verification `not_stated`
 * and no value, as on the offer page). Null for any other field or one outside this tender.
 */
export async function getAskPrefill(tenderId: string, offerFieldId: string | undefined): Promise<AskPrefill | null> {
  if (!offerFieldId || !UUID.test(offerFieldId) || !UUID.test(tenderId)) return null;
  const [row] = await db
    .select({ offerId: offerFields.offerId, fieldKey: offerFields.fieldKey, countryCode: offerFields.countryCode, agencyName: agencies.name })
    .from(offerFields)
    .innerJoin(offers, eq(offers.id, offerFields.offerId))
    .innerJoin(agencies, eq(agencies.id, offers.agencyId))
    .where(and(eq(offerFields.id, offerFieldId), eq(offers.tenderId, tenderId), eq(offerFields.verification, "not_stated"), isNull(offerFields.value)));
  if (!row) return null;
  return { offerFieldId, ...row, question: suggestedQuestion(row.fieldKey, row.countryCode) };
}

/** The offers of a tender, for the forms' bidder lists. */
export async function getClarificationOffers(tenderId: string): Promise<{ offerId: string; agencyName: string }[]> {
  if (!UUID.test(tenderId)) return [];
  return db
    .select({ offerId: offers.id, agencyName: agencies.name })
    .from(offers)
    .innerJoin(agencies, eq(agencies.id, offers.agencyId))
    .where(eq(offers.tenderId, tenderId))
    .orderBy(asc(offers.receivedOn), asc(agencies.name));
}
