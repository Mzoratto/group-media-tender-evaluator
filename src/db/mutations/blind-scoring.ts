import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges } from "@/db/audit";
import { criteria, tenders } from "@/db/schema";
import { BLIND_QUALITY_REASON, blindBarsScore } from "@/domain/blinding";
import type { RoleActor } from "./compliance";
import type { MutationResult } from "./tender-settings";

// Blind mode and score locking (DS3, D53/D54). Only procurement sets either; every change is audited on the tender.
// A lock blocks score changes until procurement unlocks with a reason; a procurement proposal needs a lock.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const LOCK_MESSAGE = "Quality scores are locked: no score changes until procurement unlocks them, with a reason.";

function requireProcurement(actor: RoleActor, what: string): void {
  if (actor.role !== "procurement") throw new Error(`Only the procurement role ${what}.`);
}

async function lockedTender(tx: Tx, tenderId: string) {
  const [t] = await tx
    .select({ blindMode: tenders.blindMode, lockedAt: tenders.scoresLockedAt })
    .from(tenders)
    .where(eq(tenders.id, tenderId))
    .for("update");
  if (!t) throw new Error("Tender not found");
  return t;
}

/**
 * Called inside every transaction that writes a score or a score suggestion: refuses while scores are locked, and a
 * quality criterion to someone who sees the names while blind mode is on (owner, after PR #23).
 */
export async function requireMayScore(tx: Tx, input: { tenderId: string; criterionId: string }, actor: RoleActor): Promise<void> {
  const [t] = await tx
    .select({ blindMode: tenders.blindMode, lockedAt: tenders.scoresLockedAt })
    .from(tenders)
    .where(eq(tenders.id, input.tenderId))
    .for("share");
  if (!t) throw new Error("Tender not found");
  if (t.lockedAt) throw new Error(LOCK_MESSAGE);
  const [c] = await tx.select({ kind: criteria.kind }).from(criteria).where(and(eq(criteria.id, input.criterionId), eq(criteria.tenderId, input.tenderId)));
  if (!c) throw new Error("Criterion not found in this tender");
  if (blindBarsScore({ blindMode: t.blindMode, scoresLocked: false }, c.kind, actor.role)) throw new Error(BLIND_QUALITY_REASON);
}

export const CRITERIA_LOCK_MESSAGE =
  "Quality scores are locked: criteria and weights cannot change until procurement unlocks the scores on the Scoring tab, with a reason.";

/** Read inside the tender update before criteria are compared: locked scores freeze criteria and weights too. */
export async function scoresLockedFor(tx: Tx, tenderId: string): Promise<boolean> {
  const [t] = await tx.select({ lockedAt: tenders.scoresLockedAt }).from(tenders).where(eq(tenders.id, tenderId)).for("share");
  return t?.lockedAt != null;
}

/** Called inside the proposal's transaction: a procurement proposal can only be saved while scores are locked (D54). */
export async function requireScoresLocked(tx: Tx, tenderId: string): Promise<void> {
  const [t] = await tx.select({ lockedAt: tenders.scoresLockedAt }).from(tenders).where(eq(tenders.id, tenderId)).for("share");
  if (!t) throw new Error("Tender not found");
  if (!t.lockedAt) throw new Error("Lock the quality scores on the Scoring tab before saving a procurement proposal.");
}

export async function setBlindMode(tenderId: string, on: boolean, actor: RoleActor): Promise<MutationResult> {
  requireProcurement(actor, "turns blind scoring on or off");
  return db.transaction(async (tx) => {
    const t = await lockedTender(tx, tenderId);
    if (t.blindMode === on) return { changed: false };
    await tx.update(tenders).set({ blindMode: on }).where(eq(tenders.id, tenderId));
    await recordChanges(tx, actor, [
      {
        tenderId,
        entity: "tender",
        entityId: tenderId,
        field: "blind_mode",
        oldValue: t.blindMode,
        newValue: on,
        note: on ? "Blind scoring on: quality scorers see the bidders as Bidder A, B... until scores are locked." : "Blind scoring off.",
      },
    ]);
    return { changed: true };
  });
}

export async function lockScores(tenderId: string, actor: RoleActor): Promise<MutationResult> {
  requireProcurement(actor, "locks quality scores");
  return db.transaction(async (tx) => {
    const t = await lockedTender(tx, tenderId);
    if (t.lockedAt) return { changed: false };
    await tx.update(tenders).set({ scoresLockedAt: new Date(), scoresLockedBy: actor.id }).where(eq(tenders.id, tenderId));
    await recordChanges(tx, actor, [
      {
        tenderId,
        entity: "tender",
        entityId: tenderId,
        field: "scores_locked",
        oldValue: false,
        newValue: true,
        note: t.blindMode ? "Quality scores locked; scorers see the bidders' names again." : "Quality scores locked.",
      },
    ]);
    return { changed: true };
  });
}

/** Unlock text: 10 to 1000 characters, like an approval comment. */
export function parseUnlockReason(reason: string): { ok: true; value: string } | { ok: false; error: string } {
  const value = reason.trim();
  if (value.length < 10 || value.length > 1000) return { ok: false, error: "Give the reason for unlocking in 10 to 1000 characters." };
  return { ok: true, value };
}

export async function unlockScores(tenderId: string, reason: string, actor: RoleActor): Promise<MutationResult> {
  requireProcurement(actor, "unlocks quality scores");
  const parsed = parseUnlockReason(reason);
  if (!parsed.ok) throw new Error(parsed.error);
  return db.transaction(async (tx) => {
    const t = await lockedTender(tx, tenderId);
    if (!t.lockedAt) return { changed: false };
    await tx.update(tenders).set({ scoresLockedAt: null, scoresLockedBy: null }).where(eq(tenders.id, tenderId));
    await recordChanges(tx, actor, [{ tenderId, entity: "tender", entityId: tenderId, field: "scores_locked", oldValue: true, newValue: false, note: parsed.value }]);
    return { changed: true };
  });
}
