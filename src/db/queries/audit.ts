import { and, count, desc, eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  agencies,
  auditLog,
  clarifications,
  contracts,
  criteria,
  negotiationRevisions,
  negotiationRounds,
  offerFields,
  offers,
  scoreSuggestions,
  tenders,
} from "@/db/schema";

export const AUDIT_PAGE_SIZE = 50;

export type AuditRow = {
  id: string;
  at: Date;
  userName: string;
  tenderId: string | null;
  tenderTitle: string | null;
  entity: string;
  entityId: string;
  field: string;
  oldValue: unknown;
  newValue: unknown;
  note: string | null;
  /** For offer, offer-field, negotiation and request rows: whose offer and which field, so the row reads without ids. */
  agencyName: string | null;
  fieldKey: string | null;
  fieldCountry: string | null;
  criterionName: string | null;
  /** For contract rows (slice 10): the supplier, so the row reads without an id. */
  contractSupplier: string | null;
};

export type AuditFilter = { tenderId?: string; entity?: string; page?: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Newest first, 50 per page. Unknown filter values match nothing rather than everything. */
export async function listAudit(filter: AuditFilter): Promise<{ rows: AuditRow[]; total: number; page: number; pages: number }> {
  const conditions: SQL[] = [];
  if (filter.tenderId !== undefined) {
    if (!UUID.test(filter.tenderId)) return { rows: [], total: 0, page: 1, pages: 1 };
    conditions.push(eq(auditLog.tenderId, filter.tenderId));
  }
  if (filter.entity) conditions.push(eq(auditLog.entity, filter.entity));
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ n }] = await db.select({ n: count() }).from(auditLog).where(where);
  const pages = Math.max(1, Math.ceil(n / AUDIT_PAGE_SIZE));
  const page = Math.min(Math.max(1, filter.page ?? 1), pages);
  const rows = await db
    .select({
      id: auditLog.id,
      at: auditLog.at,
      userName: auditLog.userName,
      tenderId: auditLog.tenderId,
      tenderTitle: tenders.title,
      entity: auditLog.entity,
      entityId: auditLog.entityId,
      field: auditLog.field,
      oldValue: auditLog.oldValue,
      newValue: auditLog.newValue,
      note: auditLog.note,
      agencyName: agencies.name,
      fieldKey: offerFields.fieldKey,
      fieldCountry: offerFields.countryCode,
      criterionName: criteria.name,
      contractSupplier: contracts.supplier,
    })
    .from(auditLog)
    .leftJoin(tenders, eq(tenders.id, auditLog.tenderId))
    // Slice 12: rounds and revised figures name their offer (and field); a request to one bidder names its bidder.
    // A bidder question's asker is never shown.
    .leftJoin(negotiationRounds, and(eq(auditLog.entity, "negotiation_round"), sql`${negotiationRounds.id}::text = ${auditLog.entityId}`))
    .leftJoin(negotiationRevisions, and(eq(auditLog.entity, "negotiation_revision"), sql`${negotiationRevisions.id}::text = ${auditLog.entityId}`))
    .leftJoin(
      clarifications,
      and(eq(auditLog.entity, "clarification"), eq(clarifications.kind, "request_to_bidder"), sql`${clarifications.id}::text = ${auditLog.entityId}`),
    )
    .leftJoin(
      offerFields,
      sql`${offerFields.id}::text = coalesce(case when ${auditLog.entity} = 'offer_field' then ${auditLog.entityId} end, ${negotiationRevisions.offerFieldId}::text)`,
    )
    .leftJoin(
      offers,
      sql`${offers.id}::text = coalesce(${offerFields.offerId}::text, ${negotiationRounds.offerId}::text, ${clarifications.offerId}::text, case when ${auditLog.entity} = 'offer' then ${auditLog.entityId} when ${auditLog.entity} in ('review_item', 'score', 'score_suggestion', 'flag_suggestion') then left(${auditLog.entityId}, 36) end)`,
    )
    .leftJoin(agencies, eq(agencies.id, offers.agencyId))
    // Scores: "<offer>:<criterion>:<scorer>"; suggestions: "<offer>:<suggestion>"; criteria (setup): "<criterion>".
    .leftJoin(scoreSuggestions, and(eq(auditLog.entity, "score_suggestion"), sql`${scoreSuggestions.id}::text = split_part(${auditLog.entityId}, ':', 2)`))
    .leftJoin(
      criteria,
      sql`${criteria.id}::text = coalesce(case when ${auditLog.entity} = 'score' then split_part(${auditLog.entityId}, ':', 2) when ${auditLog.entity} = 'criterion' then ${auditLog.entityId} end, ${scoreSuggestions.criterionId}::text)`,
    )
    .leftJoin(contracts, and(eq(auditLog.entity, "contract"), sql`${contracts.id}::text = ${auditLog.entityId}`))
    .where(where)
    .orderBy(desc(auditLog.at), desc(auditLog.id))
    .limit(AUDIT_PAGE_SIZE)
    .offset((page - 1) * AUDIT_PAGE_SIZE);
  return { rows, total: n, page, pages };
}

export async function listAuditTenders(): Promise<{ id: string; title: string }[]> {
  return db.select({ id: tenders.id, title: tenders.title }).from(tenders).orderBy(tenders.title);
}
