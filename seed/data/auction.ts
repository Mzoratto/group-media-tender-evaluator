import type { CountryCode } from "@/domain/countries";
import { seedUuid, type SeedClock } from "../ids";
import { SAMPLE_COUNTRY_PLANS, SAMPLE_FX, SAMPLE_TENDER_TERMS } from "./sample-tender";
import { SEED_BUYER_ID } from "./users";

// The e-auction sample (slice 12, owner): a separate small tender, flagged as a sample like the planted test cases
// (D22), so its auction never counts in the main demo's figures. A reverse e-auction for an out-of-home production lot
// that ran in an external tool, recorded round by round: three fictional production companies, three rounds.
// Names checked by web search when this slice was built: no company found under Haldrimore, Vesperlund or Quenthaven.

export const AUCTION_TENDER_ID = seedUuid("tender:sample-auction");
export const AUCTION_TENDER_TITLE = "Sample: out-of-home production e-auction";
export const AUCTION_TENDER_TERMS = { ...SAMPLE_TENDER_TERMS, type: "rfq", category: "production", contractMonths: 12 };
export const AUCTION_COUNTRY_PLANS = SAMPLE_COUNTRY_PLANS;
export const AUCTION_FX = SAMPLE_FX;
export const AUCTION_CRITERIA_FIXED_DAYS_AGO = 20;
export const AUCTION_ID = seedUuid("auction:sample-ooh");

export const AUCTION_AGENCIES = [
  { key: "haldrimore", name: "Haldrimore Productions" },
  { key: "vesperlund", name: "Vesperlund Print & Build" },
  { key: "quenthaven", name: "Quenthaven Outdoor" },
].map((a) => ({ id: seedUuid(`agency:${a.key}`), key: a.key, name: a.name, scope: "local" as const, homeCountry: "CZ" as CountryCode }));

/** CZK bids per round, by participant key. Lowest opening 2,380,000 (Vesperlund); winning final 2,240,000 (Haldrimore). */
const BIDS: Record<string, string[]> = {
  haldrimore: ["2450000.00", "2310000.00", "2240000.00"],
  vesperlund: ["2380000.00", "2290000.00", "2255000.00"],
  quenthaven: ["2520000.00", "2400000.00", "2400000.00"],
};

const participantId = (key: string) => seedUuid(`auction-participant:sample-ooh:${key}`);

export function seedAuction(clock: SeedClock, now: Date) {
  const heldOn = clock.daysAgo(5);
  return {
    auction: {
      id: AUCTION_ID,
      tenderId: AUCTION_TENDER_ID,
      lot: "Out-of-home production 2027, Czech Republic: printing and installing billboard and city-light campaigns",
      currency: "CZK",
      heldOn,
      status: "closed",
      createdBy: SEED_BUYER_ID,
      closedBy: SEED_BUYER_ID,
      closedAt: new Date(now.getTime() - 5 * 86_400_000),
      // Explicit, so the demo reset restores exactly the seeded row (the column would otherwise default to now()).
      createdAt: new Date(now.getTime() - 7 * 86_400_000),
    },
    participants: AUCTION_AGENCIES.map((a) => ({ id: participantId(a.key), auctionId: AUCTION_ID, agencyId: a.id })),
    bids: AUCTION_AGENCIES.flatMap((a) =>
      BIDS[a.key].map((amount, i) => ({
        id: seedUuid(`auction-bid:sample-ooh:${a.key}:${i + 1}`),
        auctionId: AUCTION_ID,
        participantId: participantId(a.key),
        round: i + 1,
        amount,
        note: null,
      })),
    ),
  };
}
