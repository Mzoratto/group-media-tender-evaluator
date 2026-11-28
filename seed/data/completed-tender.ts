import type { negotiationRevisions, negotiationRounds } from "@/db/schema";
import type { CriterionKey } from "@/domain/criteria-template";
import type { CountryCode } from "@/domain/countries";
import { seedUuid, type SeedClock } from "../ids";
import { criterionId } from "./scores";
import { SEED_COUNTRY_PLANS, SEED_TENDER_TERMS } from "./tender";
import { SEED_BUYER_ID, SEED_USERS } from "./users";

// A finished tender (owner, after PR #21): small, two markets, two offers, every field confirmed, every score given,
// one negotiation round whose revised figure is confirmed, a procurement proposal and a named approval by someone
// else. Not a sample: it counts on the dashboard and in reports. Its figures come from the app's own functions and
// are pinned in tests/integration/completed-tender.test.ts. The offers' documents and extractions are hand-written
// (seed/completed/), never re-recorded. Media buying like the main tender: the cost model prices a media plan from
// CPMs, so another category would need new maths.

export const COMPLETED_TENDER_ID = seedUuid("tender:completed");
export const COMPLETED_TENDER_TITLE = "Online and TV media buying for Slovakia and Croatia";

/** Days before the seed date (D50: criteria fixed before the first offer arrived). */
export const COMPLETED_DAYS_AGO = {
  criteriaFixed: 40,
  roundRequested: 30,
  replyReceived: 27,
  revisionConfirmed: 26,
  scored: 25,
  /** DS3 (D54): Petra locks the quality scores before proposing; a proposal needs locked scores. */
  scoresLocked: 21,
  proposed: 20,
  approved: 18,
} as const;

const plan = (code: CountryCode, budget: string) => {
  const p = SEED_COUNTRY_PLANS.find((x) => x.code === code);
  if (!p) throw new Error(`${code} plan missing`);
  return { ...p, budget };
};

export const COMPLETED_COUNTRY_PLANS = [plan("SK", "400000"), plan("HR", "300000")];
export const COMPLETED_FX = [{ currency: "EUR" as const, ratePerEur: "1.000000" }];
export const COMPLETED_TENDER_TERMS = {
  ...SEED_TENDER_TERMS,
  contractMonths: 12,
  savingsBaselineEur: "770000.00",
} as const;

export function completedBaselineLabel(seedYear: number): string {
  return `${seedYear} contracted rates for Slovakia and Croatia applied to the ${seedYear + 1} plan`;
}

export const COMPLETED_AGENCIES = [
  { key: "tatrion", name: "Tatrion Media Partners", scope: "group" as const, homeCountry: "SK" as CountryCode, receivedDaysAgo: 35 },
  { key: "adrivale", name: "Adrivale Media", scope: "group" as const, homeCountry: "HR" as CountryCode, receivedDaysAgo: 34 },
];

export const completedOfferId = (key: string): string => seedUuid(`offer:${COMPLETED_TENDER_ID}:${key}`);

export const COMPLETED_ROUND_ID = seedUuid("negotiation-round:completed:adrivale:1");
export const COMPLETED_REVISION_ID = seedUuid("negotiation-revision:completed:adrivale:1:SK:fixed_fee_annual");
/** Adrivale's fixed annual fee for Slovakia: 26,000 EUR offered, 21,500 EUR after round 1. */
export const ADRIVALE_REVISED_FEE_SK = "21500";

/** The award the approver approves: one agency for both markets, over the best mix's two. */
export const COMPLETED_APPROVED_OPTION = completedOfferId("adrivale");
export const COMPLETED_PROPOSAL_REASONS =
  "Adrivale Media alone: one agency and one contract for both markets after its lower Slovak fee in round 1. The best mix is cheaper, but it needs two agencies for two small markets.";
export const COMPLETED_APPROVAL_COMMENT = "Approved: one agency for Slovakia and Croatia, at the fee agreed in round 1.";

const userId = (key: string): string => {
  const u = SEED_USERS.find((x) => x.key === key);
  if (!u) throw new Error(`Seed user ${key} missing`);
  return u.id;
};

/** Petra (procurement) proposes; Martin (procurement, approver) approves: four eyes (D38). */
export const COMPLETED_PROPOSER = "petra";
export const COMPLETED_APPROVER = "martin";

type Agency = "tatrion" | "adrivale";
const S: [Agency, CriterionKey, "petra" | "tomasz" | "ivana" | "ana", number, string][] = [
  ["tatrion", "commercial_terms", "petra", 4, "Retainer per market, audit rights, 60-day payment; ends without renewal."],
  ["adrivale", "commercial_terms", "petra", 4, "Fixed fee per market, lowered for Slovakia in round 1; audit rights and 60-day payment."],
  ["tatrion", "strategy", "tomasz", 4, "Clear plan for both markets, strongest on online video."],
  ["tatrion", "strategy", "ivana", 3, "Brand line across the two markets only sketched."],
  ["tatrion", "strategy", "ana", 4, "Sensible split between TV and online for a small budget."],
  ["adrivale", "strategy", "tomasz", 4, "Good Croatian TV buying; Slovak plan solid."],
  ["adrivale", "strategy", "ivana", 4, "Keeps one brand line across both markets."],
  ["adrivale", "strategy", "ana", 4, "Practical plan that fits the budget."],
  ["tatrion", "team", "tomasz", 4, "Strategy lead in Bratislava and a buyer in each market."],
  ["tatrion", "team", "ivana", 4, "Local buyers in both markets."],
  ["tatrion", "team", "ana", 3, "Small team; the Zagreb desk is new."],
  ["adrivale", "team", "tomasz", 3, "One buyer in Bratislava for the whole Slovak plan."],
  ["adrivale", "team", "ivana", 4, "Experienced account director in Zagreb."],
  ["adrivale", "team", "ana", 4, "Team sized for two small markets."],
  ["tatrion", "data", "tomasz", 3, "Monthly reports only; data belongs to the client."],
  ["tatrion", "data", "ivana", 3, "Basic reporting."],
  ["tatrion", "data", "ana", 4, "Reporting cadence fits our reviews."],
  ["adrivale", "data", "tomasz", 4, "Weekly dashboards; data belongs to the client."],
  ["adrivale", "data", "ivana", 3, "Dashboards in English only."],
  ["adrivale", "data", "ana", 4, "Clear reporting for both markets."],
];

export function completedScores(now: Date) {
  const at = new Date(now.getTime() - COMPLETED_DAYS_AGO.scored * 86_400_000);
  return S.map(([agency, criterion, scorer, score, comment]) => {
    const oid = completedOfferId(agency);
    return {
      id: seedUuid(`score:${oid}:${criterion}:${scorer}`),
      tenderId: COMPLETED_TENDER_ID,
      offerId: oid,
      criterionId: criterionId(COMPLETED_TENDER_ID, criterion),
      scorerId: userId(scorer),
      score,
      comment,
      suggestionId: null,
      createdAt: at,
      updatedAt: at,
    };
  });
}

/** The round and its revised figure, pending: the seed confirms it after its transaction with the app's own mutation. */
export function completedNegotiation(clock: SeedClock, offerFieldId: (oid: string, country: string | null, key: string) => string) {
  const adrivale = completedOfferId("adrivale");
  const at = (daysAgo: number, time: string) => new Date(`${clock.daysAgo(daysAgo)}T${time}Z`);
  const round: typeof negotiationRounds.$inferInsert = {
    id: COMPLETED_ROUND_ID,
    tenderId: COMPLETED_TENDER_ID,
    offerId: adrivale,
    roundNo: 1,
    requestedOn: clock.daysAgo(COMPLETED_DAYS_AGO.roundRequested),
    requestText: "Thank you for your offer. Please review your fixed annual fee for Slovakia against the planned volume and send your best and final figure.",
    loggedBy: SEED_BUYER_ID,
    replyReceivedOn: clock.daysAgo(COMPLETED_DAYS_AGO.replyReceived),
    createdAt: at(COMPLETED_DAYS_AGO.roundRequested, "09:00:00"),
  };
  const revision: typeof negotiationRevisions.$inferInsert = {
    id: COMPLETED_REVISION_ID,
    roundId: COMPLETED_ROUND_ID,
    clarificationId: null,
    offerFieldId: offerFieldId(adrivale, "SK", "fixed_fee_annual"),
    oldValue: { amount: "26000", currency: "EUR", tiers: null },
    newValue: { amount: ADRIVALE_REVISED_FEE_SK, currency: "EUR", tiers: null },
    sourceKind: "document",
    sourceLabel: "Revised offer, round 1, p. 1",
    status: "pending",
    loggedBy: SEED_BUYER_ID,
    loggedAt: at(COMPLETED_DAYS_AGO.replyReceived, "15:00:00"),
    decidedBy: null,
    decidedAt: null,
    decisionNote: null,
  };
  return { round, revision };
}
