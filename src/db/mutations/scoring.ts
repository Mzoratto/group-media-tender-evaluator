import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { recordChanges } from "@/db/audit";
import { criteria, offers, scores, scoreSuggestions } from "@/db/schema";
import { parseScore } from "@/domain/edit-rules";
import { requireMayScore } from "./blind-scoring";
import type { RoleActor } from "./compliance";
import type { MutationResult } from "./tender-settings";

// People's scores and the resolution of score suggestions (slice 05). A suggestion never counts until a
// person accepts it (their score = the suggestion) or changes it (their own score); both need a comment.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function requireScorer(actor: RoleActor): void {
  if (actor.role === "legal") throw new Error("Users with the Legal role do not score offers.");
}

async function checkTarget(tx: Tx, tenderId: string, offerId: string, criterionId: string): Promise<void> {
  const [c] = await tx.select().from(criteria).where(and(eq(criteria.id, criterionId), eq(criteria.tenderId, tenderId)));
  if (!c) throw new Error("Criterion not found in this tender");
  if (c.method !== "hand_scored") throw new Error("Price is calculated, not scored by hand.");
  const [o] = await tx.select({ id: offers.id }).from(offers).where(and(eq(offers.id, offerId), eq(offers.tenderId, tenderId)));
  if (!o) throw new Error("Offer not found in this tender");
}

/** Insert or update the actor's score; audit old and new. Returns whether anything changed. */
async function writeScore(
  tx: Tx,
  input: { tenderId: string; offerId: string; criterionId: string; score: number; comment: string; suggestionId: string | null },
  actor: RoleActor,
): Promise<boolean> {
  // D54 and the blind rule: no score change while locked, and no quality score from someone who sees the names while
  // blind mode is on, whether typed or settled from a suggestion.
  await requireMayScore(tx, input, actor);
  const where = and(eq(scores.offerId, input.offerId), eq(scores.criterionId, input.criterionId), eq(scores.scorerId, actor.id));
  const [existing] = await tx.select().from(scores).where(where).for("update");
  if (existing && existing.score === input.score && existing.comment === input.comment && existing.suggestionId === input.suggestionId) return false;
  const now = new Date();
  if (existing) {
    await tx.update(scores).set({ score: input.score, comment: input.comment, suggestionId: input.suggestionId, updatedAt: now }).where(where);
  } else {
    await tx.insert(scores).values({ ...input, scorerId: actor.id, createdAt: now, updatedAt: now });
  }
  await recordChanges(tx, actor, [
    {
      tenderId: input.tenderId,
      entity: "score",
      entityId: `${input.offerId}:${input.criterionId}:${actor.id}`,
      field: "score",
      oldValue: existing?.score ?? null,
      newValue: input.score,
      note: input.comment,
    },
  ]);
  return true;
}

export async function submitScore(
  input: { tenderId: string; offerId: string; criterionId: string; score: string; comment: string },
  actor: RoleActor,
): Promise<MutationResult> {
  requireScorer(actor);
  const parsed = parseScore(input.score, input.comment);
  if (!parsed.ok) throw new Error(Object.values(parsed.errors).join(" "));
  return db.transaction(async (tx) => {
    await checkTarget(tx, input.tenderId, input.offerId, input.criterionId);
    const changed = await writeScore(tx, { ...input, ...parsed.value, suggestionId: null }, actor);
    return { changed };
  });
}

export async function resolveSuggestion(
  input: { tenderId: string; suggestionId: string; mode: "accept" | "change"; score: string; comment: string },
  actor: RoleActor,
): Promise<MutationResult> {
  requireScorer(actor);
  return db.transaction(async (tx) => {
    const [s] = await tx
      .select()
      .from(scoreSuggestions)
      .where(and(eq(scoreSuggestions.id, input.suggestionId), eq(scoreSuggestions.tenderId, input.tenderId)))
      .for("update");
    if (!s) throw new Error("Suggestion not found");
    if (s.status !== "pending") throw new Error("This suggestion has already been resolved.");
    const final = input.mode === "accept" ? String(s.suggestedScore) : input.score;
    const parsed = parseScore(final, input.comment);
    if (!parsed.ok) throw new Error(Object.values(parsed.errors).join(" "));
    const status = input.mode === "accept" ? "accepted" : "changed";

    await tx
      .update(scoreSuggestions)
      .set({ status, resolvedBy: actor.id, resolvedAt: new Date(), finalScore: parsed.value.score, finalComment: parsed.value.comment })
      .where(eq(scoreSuggestions.id, s.id));
    await recordChanges(tx, actor, [
      {
        tenderId: input.tenderId,
        entity: "score_suggestion",
        entityId: `${s.offerId}:${s.id}`,
        field: "status",
        oldValue: { status: "pending", suggested: s.suggestedScore },
        newValue: { status, final: parsed.value.score },
        note: `Suggested ${s.suggestedScore}, final ${parsed.value.score}: ${parsed.value.comment}`,
      },
    ]);
    await writeScore(tx, { tenderId: input.tenderId, offerId: s.offerId, criterionId: s.criterionId, ...parsed.value, suggestionId: s.id }, actor);
    return { changed: true };
  });
}
