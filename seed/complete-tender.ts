import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { lockScores } from "@/db/mutations/blind-scoring";
import { approveMemo } from "@/db/mutations/memo";
import { proposeOption } from "@/db/mutations/memo-proposal";
import { confirmRevision } from "@/db/mutations/negotiation";
import { auditLog, memoApprovals, memoProposals, negotiationRevisions, offerFields, tenders } from "@/db/schema";
import {
  COMPLETED_APPROVAL_COMMENT,
  COMPLETED_APPROVED_OPTION,
  COMPLETED_APPROVER,
  COMPLETED_DAYS_AGO,
  COMPLETED_PROPOSAL_REASONS,
  COMPLETED_PROPOSER,
  COMPLETED_REVISION_ID,
  COMPLETED_TENDER_ID,
  completedOfferId,
} from "./data/completed-tender";
import { offerFieldId } from "./data/offers";
import { SEED_USERS } from "./data/users";
import { seedUuid, type SeedClock } from "./ids";

// The completed tender's last three steps (owner, after PR #21) go through the app's own mutations, so every rule
// holds exactly as in the app: only procurement confirms a cost figure (D64), the approval stores the memo it
// approves and its hash (D11), and whoever proposed cannot approve (D38). They run after the seed's transaction has
// committed, because the memo is built by the app's queries; until they finish (well under a second) readers see the
// tender in evaluation with its revised figure pending. Each step's audit rows, proposal and approval then get fixed
// ids and the seed's dates, so the next seed replaces exactly them (D20) and never a visitor's row.

/** The rows these steps create, by fixed id; the seed's transaction deletes them before they are written again. */
export const COMPLETED_STEP_IDS = {
  proposal: seedUuid("memo-proposal:completed"),
  approval: seedUuid("memo-approval:completed"),
  audit: (entity: string, field: string, entityId: string) => seedUuid(`audit:completed:${entity}:${field}:${entityId}`),
};

const actor = (key: string) => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`Seed user ${key} missing`);
  return { id: u.id, name: u.name, role: u.role, canApprove: u.canApprove };
};

const dbNow = async (): Promise<Date> => {
  const { rows } = await db.execute<{ now: Date }>(sql`select now() as now`);
  return new Date(rows[0].now);
};

/** Gives the audit rows the app wrote for this tender since `since` fixed ids and the step's date, a second apart. */
async function settleAudit(since: Date, at: Date): Promise<void> {
  const rows = await db
    .select({ id: auditLog.id, entity: auditLog.entity, field: auditLog.field, entityId: auditLog.entityId })
    .from(auditLog)
    .where(and(eq(auditLog.tenderId, COMPLETED_TENDER_ID), gte(auditLog.at, since)));
  for (const [i, r] of rows.entries()) {
    await db
      .update(auditLog)
      .set({ id: COMPLETED_STEP_IDS.audit(r.entity, r.field, r.entityId), at: new Date(at.getTime() + i * 1000) })
      .where(eq(auditLog.id, r.id));
  }
}

/**
 * Confirms the revised figure, proposes and approves, through the app's mutations on the app's database. Refuses
 * unless that database is the one the seed just wrote (the completed tender carries this seed's `createdAt`).
 */
export async function completeTender(clock: SeedClock, now: Date): Promise<void> {
  const [tender] = await db.select({ createdAt: tenders.createdAt }).from(tenders).where(eq(tenders.id, COMPLETED_TENDER_ID));
  if (!tender || tender.createdAt.getTime() !== now.getTime()) {
    throw new Error("DATABASE_URL is not the database being seeded (DATABASE_URL_UNPOOLED): the completed tender's approval was not written.");
  }
  const at = (daysAgo: number, time: string) => new Date(`${clock.daysAgo(daysAgo)}T${time}Z`);

  // 1. Petra (procurement) confirms Adrivale's revised Slovak fee: it becomes the offer's figure.
  let since = await dbNow();
  await confirmRevision(COMPLETED_REVISION_ID, actor(COMPLETED_PROPOSER));
  const confirmedAt = at(COMPLETED_DAYS_AGO.revisionConfirmed, "10:00:00");
  await db.update(negotiationRevisions).set({ decidedAt: confirmedAt }).where(eq(negotiationRevisions.id, COMPLETED_REVISION_ID));
  const [revision] = await db.select({ offerFieldId: negotiationRevisions.offerFieldId }).from(negotiationRevisions).where(eq(negotiationRevisions.id, COMPLETED_REVISION_ID));
  await db.update(offerFields).set({ reviewedAt: confirmedAt }).where(eq(offerFields.id, revision.offerFieldId));
  await settleAudit(since, confirmedAt);

  // 2a. Petra locks the quality scores (D54): a proposal needs them locked.
  since = await dbNow();
  await lockScores(COMPLETED_TENDER_ID, actor(COMPLETED_PROPOSER));
  const lockedAt = at(COMPLETED_DAYS_AGO.scoresLocked, "09:00:00");
  await db.update(tenders).set({ scoresLockedAt: lockedAt }).where(eq(tenders.id, COMPLETED_TENDER_ID));
  await settleAudit(since, lockedAt);

  // 2. Petra proposes. The memo hashes the proposal's date, so it is moved before anyone approves.
  since = await dbNow();
  await proposeOption({ tenderId: COMPLETED_TENDER_ID, optionId: COMPLETED_APPROVED_OPTION, reasons: COMPLETED_PROPOSAL_REASONS }, actor(COMPLETED_PROPOSER));
  const proposedAt = at(COMPLETED_DAYS_AGO.proposed, "11:00:00");
  await db
    .update(memoProposals)
    .set({ id: COMPLETED_STEP_IDS.proposal, proposedAt })
    .where(and(eq(memoProposals.tenderId, COMPLETED_TENDER_ID), gte(memoProposals.proposedAt, since)));
  await settleAudit(since, proposedAt);

  // 3. Martin, an approver who did not propose, approves the same option.
  since = await dbNow();
  await approveMemo({ tenderId: COMPLETED_TENDER_ID, optionId: COMPLETED_APPROVED_OPTION, comment: COMPLETED_APPROVAL_COMMENT }, actor(COMPLETED_APPROVER));
  const approvedAt = at(COMPLETED_DAYS_AGO.approved, "14:00:00");
  await db
    .update(memoApprovals)
    .set({ id: COMPLETED_STEP_IDS.approval, approvedAt })
    .where(and(eq(memoApprovals.tenderId, COMPLETED_TENDER_ID), gte(memoApprovals.approvedAt, since)));
  await settleAudit(since, approvedAt);
}

/** What the seed's transaction removes before the steps run again (a seed without `clear` keeps visitors' rows). */
export async function clearCompletedSteps(tx: Pick<typeof db, "delete">): Promise<void> {
  await tx.delete(memoApprovals).where(eq(memoApprovals.id, COMPLETED_STEP_IDS.approval));
  await tx.delete(memoProposals).where(eq(memoProposals.id, COMPLETED_STEP_IDS.proposal));
  await tx.delete(auditLog).where(and(eq(auditLog.tenderId, COMPLETED_TENDER_ID), inArray(auditLog.id, completedAuditIds())));
}

/** The fixed audit ids the steps produce: the confirmation's three rows, the lock, the proposal and the approval. */
function completedAuditIds(): string[] {
  const fee = offerFieldId(completedOfferId("adrivale"), "SK", "fixed_fee_annual");
  return [
    COMPLETED_STEP_IDS.audit("offer_field", "value", fee),
    COMPLETED_STEP_IDS.audit("offer_field", "review_status", fee),
    COMPLETED_STEP_IDS.audit("negotiation_revision", "status", COMPLETED_REVISION_ID),
    COMPLETED_STEP_IDS.audit("tender", "scores_locked", COMPLETED_TENDER_ID),
    COMPLETED_STEP_IDS.audit("memo", "proposal", COMPLETED_TENDER_ID),
    COMPLETED_STEP_IDS.audit("memo", "approval", COMPLETED_TENDER_ID),
  ];
}
