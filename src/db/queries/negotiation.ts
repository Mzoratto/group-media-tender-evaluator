import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { getCostInputs } from "@/db/queries/tenders";
import { clarifications, negotiationRevisions, negotiationRounds, offerFields, offers, users } from "@/db/schema";
import { countryOrder } from "@/domain/countries";
import { offerNegotiationFigures, type OfferNegotiationFigures, type RevisionSourceKind, type RevisionStatus } from "@/domain/negotiation";
import { COUNTRY_FIELD_ORDER, FIELD_LABELS, GROUP_FIELD_ORDER } from "@/domain/offer-fields";

// Negotiation rounds and revised figures per offer (slice 12), with each offer's saving against its own first offer.

export type RoundView = {
  id: string;
  offerId: string;
  roundNo: number;
  requestedOn: string;
  requestText: string;
  loggedByName: string;
  replyReceivedOn: string | null;
};

export type RevisionView = {
  id: string;
  offerId: string;
  offerFieldId: string;
  fieldKey: string;
  countryCode: string | null;
  fieldLabel: string;
  origin: { kind: "round"; roundId: string; roundNo: number } | { kind: "clarification"; clarificationId: string; question: string };
  oldValue: unknown;
  newValue: unknown;
  sourceKind: RevisionSourceKind;
  sourceLabel: string;
  status: RevisionStatus;
  loggedByName: string;
  loggedAt: Date;
  decidedByName: string | null;
  decidedAt: Date | null;
  decisionNote: string | null;
};

export type NegotiationField = { id: string; fieldKey: string; countryCode: string | null; label: string; value: unknown };

export type OfferNegotiation = {
  offerId: string;
  agencyName: string;
  countries: string[];
  /** Every field of the offer, group-level first, for the "log a revised figure" picker. */
  fields: NegotiationField[];
  /** Oldest first. */
  rounds: RoundView[];
  /** Newest first. */
  revisions: RevisionView[];
  /** In the view: the country's totals, or the group's. */
  figures: OfferNegotiationFigures;
  /** Always the group-level figures (shown labelled "Group level" in a country view). */
  groupFigures: OfferNegotiationFigures;
};

const fieldRank = (f: { countryCode: string | null; fieldKey: string }): number[] =>
  f.countryCode === null
    ? [0, 0, GROUP_FIELD_ORDER.indexOf(f.fieldKey)]
    : [1, countryOrder(f.countryCode), COUNTRY_FIELD_ORDER.indexOf(f.fieldKey)];

function byRank(a: { countryCode: string | null; fieldKey: string }, b: { countryCode: string | null; fieldKey: string }): number {
  const [x, y] = [fieldRank(a), fieldRank(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** Every offer's rounds, revised figures and savings (expected scenario). Null for an unknown tender. Cached per request. */
export const getNegotiation = cache(async (tenderId: string, country: string | null): Promise<OfferNegotiation[] | null> => {
  const inputs = await getCostInputs(tenderId);
  if (!inputs) return null;
  const offerIds = inputs.offers.map((o) => o.offerId);
  if (offerIds.length === 0) return [];

  const [fieldRows, roundRows, revisionRows, userRows] = await Promise.all([
    db
      .select({
        id: offerFields.id,
        offerId: offerFields.offerId,
        countryCode: offerFields.countryCode,
        fieldKey: offerFields.fieldKey,
        value: offerFields.value,
        reviewStatus: offerFields.reviewStatus,
      })
      .from(offerFields)
      .where(inArray(offerFields.offerId, offerIds)),
    db.select().from(negotiationRounds).where(eq(negotiationRounds.tenderId, tenderId)).orderBy(asc(negotiationRounds.roundNo)),
    db
      .select({
        revision: negotiationRevisions,
        offerId: offerFields.offerId,
        fieldKey: offerFields.fieldKey,
        countryCode: offerFields.countryCode,
        question: clarifications.question,
      })
      .from(negotiationRevisions)
      .innerJoin(offerFields, eq(offerFields.id, negotiationRevisions.offerFieldId))
      .leftJoin(clarifications, eq(clarifications.id, negotiationRevisions.clarificationId))
      .where(inArray(offerFields.offerId, offerIds)),
    db.select({ id: users.id, name: users.name }).from(users),
  ]);
  const userName = new Map(userRows.map((u) => [u.id, u.name]));
  const name = (id: string | null) => (id ? (userName.get(id) ?? "Unknown user") : null);
  const roundNo = new Map(roundRows.map((r) => [r.id, r.roundNo]));

  return inputs.offers.map((o) => {
    const rows = fieldRows.filter((f) => f.offerId === o.offerId);
    const revisions: RevisionView[] = revisionRows
      .filter((r) => r.offerId === o.offerId)
      .map(({ revision: r, ...f }) => ({
        id: r.id,
        offerId: f.offerId,
        offerFieldId: r.offerFieldId,
        fieldKey: f.fieldKey,
        countryCode: f.countryCode,
        fieldLabel: FIELD_LABELS[f.fieldKey] ?? f.fieldKey,
        origin: r.roundId
          ? { kind: "round" as const, roundId: r.roundId, roundNo: roundNo.get(r.roundId) ?? 0 }
          : { kind: "clarification" as const, clarificationId: r.clarificationId ?? "", question: f.question ?? "" },
        oldValue: r.oldValue,
        newValue: r.newValue,
        sourceKind: r.sourceKind as RevisionSourceKind,
        sourceLabel: r.sourceLabel,
        status: r.status as RevisionStatus,
        loggedByName: name(r.loggedBy) ?? "",
        loggedAt: r.loggedAt,
        decidedByName: name(r.decidedBy),
        decidedAt: r.decidedAt,
        decisionNote: r.decisionNote,
      }))
      .sort((a, b) => b.loggedAt.getTime() - a.loggedAt.getTime());
    const facts = revisions.map((r) => ({ offerFieldId: r.offerFieldId, status: r.status, oldValue: r.oldValue, newValue: r.newValue, decidedAt: r.decidedAt }));
    const figuresIn = (view: string | null) =>
      offerNegotiationFigures({ plans: inputs.plans, fx: inputs.fx, countries: o.input.countries, rows, revisions: facts, country: view });
    const groupFigures = figuresIn(null);
    return {
      offerId: o.offerId,
      agencyName: o.agencyName,
      countries: o.input.countries,
      fields: rows
        .map((f) => ({ id: f.id, fieldKey: f.fieldKey, countryCode: f.countryCode, label: FIELD_LABELS[f.fieldKey] ?? f.fieldKey, value: f.value }))
        .sort(byRank),
      rounds: roundRows
        .filter((r) => r.offerId === o.offerId)
        .map((r) => ({
          id: r.id,
          offerId: r.offerId,
          roundNo: r.roundNo,
          requestedOn: r.requestedOn,
          requestText: r.requestText,
          loggedByName: name(r.loggedBy) ?? "",
          replyReceivedOn: r.replyReceivedOn,
        })),
      revisions,
      figures: country && o.input.countries.includes(country) ? figuresIn(country) : groupFigures,
      groupFigures,
    };
  });
});

/** For the Negotiation tab: rounds still waiting for a reply and revised figures waiting for a person's confirmation. */
export async function getNegotiationCounts(tenderId: string): Promise<{ awaitingReply: number; pendingConfirmation: number }> {
  const [[awaiting], [pending]] = await Promise.all([
    db
      .select({ n: count() })
      .from(negotiationRounds)
      .where(and(eq(negotiationRounds.tenderId, tenderId), isNull(negotiationRounds.replyReceivedOn))),
    db
      .select({ n: count() })
      .from(negotiationRevisions)
      .innerJoin(offerFields, eq(offerFields.id, negotiationRevisions.offerFieldId))
      .innerJoin(offers, eq(offers.id, offerFields.offerId))
      .where(and(eq(offers.tenderId, tenderId), eq(negotiationRevisions.status, "pending"))),
  ]);
  return { awaitingReply: awaiting.n, pendingConfirmation: pending.n };
}

export type ClarificationPrefill = { clarificationId: string; offerId: string; offerFieldId: string | null; question: string; answeredOn: string | null };

/**
 * `?clarification=<id>` on the Negotiation page: the request to one bidder whose reply carries a revised figure, with
 * the field it asked about when it names one. Null when the id is not such a request in this tender.
 */
export async function getClarificationPrefill(tenderId: string, clarificationId: string): Promise<ClarificationPrefill | null> {
  if (!/^[0-9a-f-]{36}$/i.test(clarificationId)) return null;
  const [c] = await db
    .select()
    .from(clarifications)
    .where(and(eq(clarifications.id, clarificationId), eq(clarifications.tenderId, tenderId), eq(clarifications.kind, "request_to_bidder")));
  if (!c?.offerId) return null;
  const [field] = c.fieldKey
    ? await db
        .select({ id: offerFields.id })
        .from(offerFields)
        .where(
          and(
            eq(offerFields.offerId, c.offerId),
            eq(offerFields.fieldKey, c.fieldKey),
            c.countryCode ? eq(offerFields.countryCode, c.countryCode) : isNull(offerFields.countryCode),
          ),
        )
    : [];
  return { clarificationId: c.id, offerId: c.offerId, offerFieldId: field?.id ?? null, question: c.question, answeredOn: c.answeredOn };
}
