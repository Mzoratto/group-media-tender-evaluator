import type { negotiationRevisions, negotiationRounds } from "@/db/schema";
import { seedUuid, type SeedClock } from "../ids";
import { offerFieldId, offerId } from "./offers";
import { MAIN_TENDER_ID } from "./tender";
import { SEED_BUYER_ID } from "./users";

// Seeded negotiation rounds on the main tender (slice 12). Revised figures stay "pending" (owner, slice 12): a confirmed
// one would change the main tender's totals, and the pinned figures must hold.

export type NegotiationSeed = {
  rounds: (typeof negotiationRounds.$inferInsert)[];
  revisions: (typeof negotiationRevisions.$inferInsert)[];
};

export const OMBREVALE_ROUND_1_ID = seedUuid("negotiation-round:ombrevale:1");
export const TESSARIDE_ROUND_1_ID = seedUuid("negotiation-round:tessaride:1");
export const OMBREVALE_TV_CPM_REVISION_ID = seedUuid("negotiation-revision:ombrevale:1:CZ:cpm.tv");
/** Ombrevale's revised TV CPM for the Czech Republic (pending; the current figure is 90.00 CZK). */
export const OMBREVALE_REVISED_TV_CPM_CZ = "84.50";

export function seedNegotiation(clock: SeedClock): NegotiationSeed {
  const ombrevale = offerId("ombrevale");
  const tessaride = offerId("tessaride");
  const at = (daysAgo: number, time: string) => new Date(`${clock.daysAgo(daysAgo)}T${time}Z`);
  return {
    rounds: [
      {
        id: OMBREVALE_ROUND_1_ID,
        tenderId: MAIN_TENDER_ID,
        offerId: ombrevale,
        roundNo: 1,
        requestedOn: clock.daysAgo(6),
        requestText:
          "Thank you for your offer. Please review your TV CPM for the Czech Republic against the planned volume and send your best and final figure, with the page of your revised offer that states it.",
        loggedBy: SEED_BUYER_ID,
        replyReceivedOn: clock.daysAgo(2),
        createdAt: at(6, "09:30:00"),
      },
      {
        id: TESSARIDE_ROUND_1_ID,
        tenderId: MAIN_TENDER_ID,
        offerId: tessaride,
        roundNo: 1,
        requestedOn: clock.daysAgo(3),
        requestText:
          "Thank you for your offer. Please review your monthly retainer in each market for the full contract term and tell us whether you can lower it.",
        loggedBy: SEED_BUYER_ID,
        replyReceivedOn: null,
        createdAt: at(3, "10:15:00"),
      },
    ],
    revisions: [
      {
        id: OMBREVALE_TV_CPM_REVISION_ID,
        roundId: OMBREVALE_ROUND_1_ID,
        clarificationId: null,
        offerFieldId: offerFieldId(ombrevale, "CZ", "cpm.tv"),
        oldValue: { amount: "90.00", currency: "CZK" },
        newValue: { amount: OMBREVALE_REVISED_TV_CPM_CZ, currency: "CZK" },
        sourceKind: "document",
        sourceLabel: "Revised offer, round 1, p. 1",
        status: "pending",
        loggedBy: SEED_BUYER_ID,
        loggedAt: at(2, "14:00:00"),
        decidedBy: null,
        decidedAt: null,
        decisionNote: null,
      },
    ],
  };
}
