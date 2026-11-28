import type { clarificationRecipients, clarifications } from "@/db/schema";
import { seedUuid, type SeedClock } from "../ids";
import { offerId } from "./offers";
import { MAIN_TENDER_ID } from "./tender";
import { SEED_BUYER_ID } from "./users";

// Three seeded clarifications on the main tender (slice 12), all fictional:
// - C-01: Wrzosmark's commercial question, answered and sent to all four bidders. The answer holds no number, name or
//   wording of any bidder (it passes the bidder-text check with no recipient's own data allowed).
// - C-02: a request to Tessaride Collective to state its payment terms (not stated in its offer), awaiting reply.
//   The memo's open question "Payment terms: not stated in the offer." links to it.
// - C-03: Oltenvia's legal-topic question, unanswered: it needs Legal review and only Legal records the answer.
//   No seeded answer states the law.

export type ClarificationSeed = {
  clarifications: (typeof clarifications.$inferInsert)[];
  recipients: (typeof clarificationRecipients.$inferInsert)[];
};

export const SEED_CLARIFICATION_IDS = {
  costBasis: seedUuid("clarification:main:cost-basis"),
  tessaridePayment: seedUuid("clarification:main:tessaride-payment"),
  liveSports: seedUuid("clarification:main:live-sports"),
};

const ALL_OFFERS = ["ombrevale", "tessaride", "wrzosmark", "oltenvia"].map(offerId);

export function seedClarifications(clock: SeedClock): ClarificationSeed {
  const answeredOn = clock.daysAgo(5);
  const requestedOn = clock.daysAgo(3);
  // Explicit, so the demo reset restores exactly the seeded rows (the column would otherwise default to now()).
  const at = (daysAgo: number, time: string) => new Date(`${clock.daysAgo(daysAgo)}T${time}Z`);
  return {
    clarifications: [
      {
        id: SEED_CLARIFICATION_IDS.costBasis,
        tenderId: MAIN_TENDER_ID,
        kind: "bidder_question",
        offerId: offerId("wrzosmark"),
        topic: "commercial",
        question: "Should ad-serving and verification costs be included in the quoted CPMs, or listed separately?",
        askedOn: clock.daysAgo(6),
        answer: "List ad-serving and verification costs separately from the CPMs. Every offer is compared on the same basis, so do not fold them into media rates.",
        answeredBy: SEED_BUYER_ID,
        answeredOn,
        createdBy: SEED_BUYER_ID,
        createdAt: at(6, "09:00:00"),
      },
      {
        id: SEED_CLARIFICATION_IDS.tessaridePayment,
        tenderId: MAIN_TENDER_ID,
        kind: "request_to_bidder",
        offerId: offerId("tessaride"),
        topic: "commercial",
        question: "Please state your payment terms for your offer as a whole.",
        askedOn: requestedOn,
        fieldKey: "payment_days",
        countryCode: null,
        createdBy: SEED_BUYER_ID,
        createdAt: at(3, "11:00:00"),
      },
      {
        id: SEED_CLARIFICATION_IDS.liveSports,
        tenderId: MAIN_TENDER_ID,
        kind: "bidder_question",
        offerId: offerId("oltenvia"),
        topic: "legal",
        question: "In Romania, may betting brand creative run in the breaks of live football broadcasts, or should the media plan keep it away from live sports?",
        askedOn: clock.daysAgo(2),
        createdBy: SEED_BUYER_ID,
        createdAt: at(2, "15:30:00"),
      },
    ],
    recipients: [
      ...ALL_OFFERS.map((o) => ({ clarificationId: SEED_CLARIFICATION_IDS.costBasis, offerId: o, sentOn: answeredOn })),
      { clarificationId: SEED_CLARIFICATION_IDS.tessaridePayment, offerId: offerId("tessaride"), sentOn: requestedOn },
    ],
  };
}
