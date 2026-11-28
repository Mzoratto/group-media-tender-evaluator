import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { agencies, criteria, offers, scores, tenders, users } from "@/db/schema";
import { BLINDED_ROLES, makeBlinder, NO_BLINDING, viewerIsBlinded, type Bidder, type Blinder } from "@/domain/blinding";
import { getCurrentUser } from "@/lib/current-user";

// Who sees which tender blind (DS3, D53/D54), for the acting user. Pages apply `blinder.deep` to the data they render;
// mutations never read through it, so nothing a blinded user saves carries a pseudonym.

export type BlindScoring = {
  blindMode: boolean;
  scoresLocked: boolean;
  lockedAt: Date | null;
  lockedByName: string | null;
};

export type TenderBlinding = {
  state: BlindScoring;
  /** True when the acting user sees this tender's bidders as "Bidder A"..: their names, documents and links are hidden. */
  viewerBlinded: boolean;
  blinder: Blinder;
};

async function readBidders(tenderIds: string[]): Promise<Map<string, Bidder[]>> {
  const rows = await db
    .select({ tenderId: offers.tenderId, offerId: offers.id, agencyName: agencies.name, receivedOn: offers.receivedOn })
    .from(offers)
    .innerJoin(agencies, eq(agencies.id, offers.agencyId))
    .where(inArray(offers.tenderId, tenderIds))
    .orderBy(asc(offers.receivedOn), asc(offers.id));
  const byTender = new Map<string, Bidder[]>();
  for (const r of rows) byTender.set(r.tenderId, [...(byTender.get(r.tenderId) ?? []), { offerId: r.offerId, agencyName: r.agencyName, receivedOn: r.receivedOn }]);
  return byTender;
}

/** The blind-scoring state of one tender and the blinder for the acting user. Cached per request. */
export const getBlinding = cache(async (tenderId: string): Promise<TenderBlinding> => {
  const [user, [row]] = await Promise.all([
    getCurrentUser(),
    db
      .select({ blindMode: tenders.blindMode, lockedAt: tenders.scoresLockedAt, lockedByName: users.name })
      .from(tenders)
      .leftJoin(users, eq(users.id, tenders.scoresLockedBy))
      .where(eq(tenders.id, tenderId)),
  ]);
  const state: BlindScoring = {
    blindMode: row?.blindMode ?? false,
    scoresLocked: row?.lockedAt != null,
    lockedAt: row?.lockedAt ?? null,
    lockedByName: row?.lockedByName ?? null,
  };
  const viewerBlinded = viewerIsBlinded(state, user.role);
  const blinder = viewerBlinded ? makeBlinder((await readBidders([tenderId])).get(tenderId) ?? []) : NO_BLINDING;
  return { state, viewerBlinded, blinder };
});

/**
 * For pages that list several tenders (dashboard, reports, audit log, benchmarks, agencies): the blinder per tender
 * the acting user sees blind. Tenders not in the map are shown with names.
 */
export const getBlindersByTender = cache(async (): Promise<Map<string, Blinder>> => {
  const user = await getCurrentUser();
  const blind = await db.select({ id: tenders.id, lockedAt: tenders.scoresLockedAt }).from(tenders).where(eq(tenders.blindMode, true));
  const ids = blind.filter((t) => viewerIsBlinded({ blindMode: true, scoresLocked: t.lockedAt !== null }, user.role)).map((t) => t.id);
  if (ids.length === 0) return new Map();
  const bidders = await readBidders(ids);
  return new Map(ids.map((id) => [id, makeBlinder(bidders.get(id) ?? [])]));
});

export type ScoreBeforeBlinding = { offerId: string; agencyName: string; criterionName: string; scorerName: string; score: number; updatedAt: Date };

/**
 * Quality scores given by someone who sees the names (procurement, Legal). While blind mode is on they cannot give one
 * (owner, after PR #23), so every row here was given before blind mode was switched on: procurement sees them listed.
 */
export async function getScoresBeforeBlinding(tenderId: string): Promise<ScoreBeforeBlinding[]> {
  return db
    .select({ offerId: scores.offerId, agencyName: agencies.name, criterionName: criteria.name, scorerName: users.name, score: scores.score, updatedAt: scores.updatedAt })
    .from(scores)
    .innerJoin(criteria, eq(criteria.id, scores.criterionId))
    .innerJoin(users, eq(users.id, scores.scorerId))
    .innerJoin(offers, eq(offers.id, scores.offerId))
    .innerJoin(agencies, eq(agencies.id, offers.agencyId))
    .where(and(eq(scores.tenderId, tenderId), eq(criteria.kind, "quality"), notInArray(users.role, [...BLINDED_ROLES])))
    .orderBy(asc(offers.receivedOn), asc(offers.id), asc(criteria.sort));
}
