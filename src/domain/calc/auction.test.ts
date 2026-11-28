import { describe, expect, it } from "vitest";
import { auctionSavings, auctionSavingsInEur, lowestPerRound, type AuctionBid } from "./auction";
import { formatPct } from "./format";
import { dec } from "./money";

const bid = (participantId: string, round: number, amount: string): AuctionBid => ({ participantId, round, amount: dec(amount) });
const names = { h: "Haldrimore Productions", v: "Vesperlund Print & Build", q: "Quenthaven Outdoor" };

// The seeded sample auction: three participants, three rounds, in CZK.
const SEEDED = [
  ...["2450000.00", "2310000.00", "2240000.00"].map((a, i) => bid("h", i + 1, a)),
  ...["2380000.00", "2290000.00", "2255000.00"].map((a, i) => bid("v", i + 1, a)),
  ...["2520000.00", "2400000.00", "2400000.00"].map((a, i) => bid("q", i + 1, a)),
];

describe("auctionSavings: lowest opening bid − lowest final bid", () => {
  it("is null without bids", () => {
    expect(auctionSavings([])).toBeNull();
  });

  it("one round: the final bids are the opening bids, so the saving is zero", () => {
    const s = auctionSavings([bid("h", 1, "1000.00"), bid("v", 1, "900.00")], { names });
    expect(s?.lowestOpening.toString()).toBe("900");
    expect(s?.lowestFinal.toString()).toBe("900");
    expect(s?.lowestFinalParticipantId).toBe("v");
    expect(s?.savingAmount.isZero()).toBe(true);
    expect(s?.savingPct.isZero()).toBe(true);
    expect(s?.tieNote).toBeNull();
  });

  it("several rounds: the seeded auction saves 140,000 CZK, 5.88% of the lowest opening bid", () => {
    const s = auctionSavings(SEEDED, { names, currency: "CZK" });
    if (!s) throw new Error("expected savings");
    expect(s.lowestOpening.toFixed(2)).toBe("2380000.00");
    expect(s.lowestOpeningParticipantId).toBe("v");
    expect(s.lowestFinal.toFixed(2)).toBe("2240000.00");
    expect(s.lowestFinalParticipantId).toBe("h");
    expect(s.savingAmount.toFixed(2)).toBe("140000.00");
    expect(formatPct(s.savingPct, 2)).toBe("5.88%");
    expect(s.tieNote).toBeNull();
  });

  it("a tie on the lowest final bid goes to the participant that reached it in an earlier round, and says so", () => {
    const s = auctionSavings([bid("v", 1, "1000"), bid("v", 2, "800"), bid("v", 3, "800"), bid("h", 1, "950"), bid("h", 2, "900"), bid("h", 3, "800")], {
      names,
      currency: "CZK",
    });
    expect(s?.lowestFinalParticipantId).toBe("v");
    expect(s?.tieNote).toBe(
      "Tie: Vesperlund Print & Build, Haldrimore Productions ended on 800.00 CZK. Vesperlund Print & Build reached it first, in round 2, so its bid is shown as the lowest final bid.",
    );
  });

  it("a participant that went down and back up reached its final amount in the round it went back up", () => {
    // Vesperlund 100 → 90 → 100 (the raise carries a note) reached 100 in round 3, not round 1; Haldrimore reached it in round 2.
    const s = auctionSavings([bid("v", 1, "100"), bid("v", 2, "90"), bid("v", 3, "100"), bid("h", 1, "110"), bid("h", 2, "100"), bid("h", 3, "100")], {
      names,
      currency: "CZK",
    });
    expect(s?.lowestFinalParticipantId).toBe("h");
    expect(s?.tieNote).toBe(
      "Tie: Haldrimore Productions, Vesperlund Print & Build ended on 100.00 CZK. Haldrimore Productions reached it first, in round 2, so its bid is shown as the lowest final bid.",
    );
  });

  it("a tie reached in the same round goes alphabetically, and says so", () => {
    const s = auctionSavings([bid("v", 1, "1000"), bid("q", 1, "1100"), bid("v", 2, "800"), bid("q", 2, "800")], { names, currency: "CZK" });
    expect(s?.lowestFinalParticipantId).toBe("q");
    expect(s?.tieNote).toBe(
      "Tie: Quenthaven Outdoor, Vesperlund Print & Build ended on 800.00 CZK, reached in the same round. Quenthaven Outdoor is shown as the lowest final bid by alphabetical order only.",
    );
    expect(s?.savingAmount.toString()).toBe("200");
  });

  it("a participant missing later rounds keeps its last recorded bid as its final bid", () => {
    const s = auctionSavings([bid("h", 1, "1000"), bid("h", 2, "700"), bid("v", 1, "950"), bid("v", 2, "900"), bid("v", 3, "850")], { names });
    expect(s?.lowestFinal.toString()).toBe("700");
    expect(s?.lowestFinalParticipantId).toBe("h");
    expect(s?.savingAmount.toString()).toBe("250");
  });

  it("lowestPerRound lists every participant on the lowest bid of each round", () => {
    const lows = lowestPerRound([bid("h", 1, "10"), bid("v", 1, "10"), bid("q", 1, "12"), bid("q", 2, "9")]);
    expect(lows.get(1)?.participantIds).toEqual(["h", "v"]);
    expect(lows.get(2)?.amount.toString()).toBe("9");
  });
});

describe("auctionSavingsInEur: EUR = amount / rate, with the formula", () => {
  it("converts the seeded CZK saving at 25 CZK per EUR", () => {
    const s = auctionSavings(SEEDED, { names });
    if (!s) throw new Error("expected savings");
    const eur = auctionSavingsInEur(s, { currency: "CZK", ratePerEur: dec("25"), date: "2026-11-20", source: "Fictional demo rate" });
    expect(eur.saving.eur.toFixed(2)).toBe("5600.00");
    expect(eur.saving.formula).toBe("140,000.00 CZK / 25.00 CZK per EUR = 5,600.00 EUR");
    expect(eur.lowestOpening.eur.toFixed(2)).toBe("95200.00");
    expect(eur.lowestFinal.eur.toFixed(2)).toBe("89600.00");
  });

  it("an auction in EUR needs no conversion and says so", () => {
    const s = auctionSavings([bid("h", 1, "1000"), bid("h", 2, "900")]);
    if (!s) throw new Error("expected savings");
    expect(auctionSavingsInEur(s, { currency: "EUR", ratePerEur: dec("1"), date: "2026-11-20", source: "-" }).saving.formula).toBe("100.00 EUR (no conversion)");
  });
});
