import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { bidderLabel, bidderLabels, blindBarsScore, makeBlinder, NO_BLINDING, viewerIsBlinded } from "./blinding";

const bidders = [
  { offerId: "o-3", agencyName: "Wrzosmark Media", receivedOn: "2026-11-19" },
  { offerId: "o-1", agencyName: "Ombrevale Media Network", receivedOn: "2026-11-18" },
  { offerId: "o-2", agencyName: "Tessaride Collective", receivedOn: "2026-11-19" },
];

describe("viewerIsBlinded (D53, D54)", () => {
  it("blinds the quality scorers while the mode is on and scores are open", () => {
    expect(viewerIsBlinded({ blindMode: true, scoresLocked: false }, "media")).toBe(true);
    expect(viewerIsBlinded({ blindMode: true, scoresLocked: false }, "marketing")).toBe(true);
    expect(viewerIsBlinded({ blindMode: true, scoresLocked: false }, "brand_crm")).toBe(true);
  });

  it("never blinds procurement or Legal, nobody when the mode is off, and returns names once scores are locked", () => {
    expect(viewerIsBlinded({ blindMode: true, scoresLocked: false }, "procurement")).toBe(false);
    expect(viewerIsBlinded({ blindMode: true, scoresLocked: false }, "legal")).toBe(false);
    expect(viewerIsBlinded({ blindMode: false, scoresLocked: false }, "media")).toBe(false);
    expect(viewerIsBlinded({ blindMode: true, scoresLocked: true }, "media")).toBe(false);
  });
});

describe("blindBarsScore (owner, after PR #23)", () => {
  const open = { blindMode: true, scoresLocked: false };
  it("bars someone who sees the names from quality criteria while blind and open", () => {
    expect(blindBarsScore(open, "quality", "procurement")).toBe(true);
    expect(blindBarsScore(open, "quality", "legal")).toBe(true);
  });

  it("leaves commercial criteria to procurement, quality to the blinded scorers, and everything once blind mode is off", () => {
    expect(blindBarsScore(open, "commercial", "procurement")).toBe(false);
    expect(blindBarsScore(open, "quality", "media")).toBe(false);
    expect(blindBarsScore({ blindMode: false, scoresLocked: false }, "quality", "procurement")).toBe(false);
    // Locked scores are refused by the lock itself, with its own reason.
    expect(blindBarsScore({ blindMode: true, scoresLocked: true }, "quality", "procurement")).toBe(false);
  });
});

describe("bidder labels", () => {
  it("follow the day the offer arrived, then the offer id, never the name", () => {
    expect([...bidderLabels(bidders)]).toEqual([
      ["o-1", "Bidder A"],
      ["o-2", "Bidder B"],
      ["o-3", "Bidder C"],
    ]);
  });

  it("run past Z", () => {
    expect([0, 3, 25, 26, 27].map(bidderLabel)).toEqual(["Bidder A", "Bidder D", "Bidder Z", "Bidder AA", "Bidder AB"]);
  });
});

describe("makeBlinder", () => {
  const b = makeBlinder(bidders);

  it("replaces full names and their distinctive words, in any case, and keeps generic words", () => {
    expect(b.text("Ombrevale Media Network alone")).toBe("Bidder A alone");
    expect(b.text("Tessaride passes back 1%; the Collective asks 120 days")).toBe("Bidder B passes back 1%; the Bidder B asks 120 days");
    expect(b.text("ombrevale-media-network.pdf")).toBe("Bidder A-media-network.pdf");
    expect(b.text("Seed: 50 of 52 fields confirmed (WRZOSMARK MEDIA)")).toBe("Seed: 50 of 52 fields confirmed (Bidder C)");
    expect(b.text("Group-wide network · 7 countries; local media agency")).toBe("Group-wide network · 7 countries; local media agency");
  });

  it("leaves words that only contain a name's word", () => {
    expect(b.text("Ombrevaleish is not a name")).toBe("Ombrevaleish is not a name");
  });

  it("rewrites strings deep in page data and leaves numbers, decimals and dates", () => {
    const at = new Date("2026-11-20T10:00:00Z");
    const data = { rows: [{ agencyName: "Tessaride Collective", total: new Decimal("10.50"), at, n: 3 }], byId: new Map([["k", { note: "Wrzosmark Media" }]]) };
    const out = b.deep(data);
    expect(out.rows[0]).toEqual({ agencyName: "Bidder B", total: new Decimal("10.50"), at, n: 3 });
    expect(out.rows[0].total).toBeInstanceOf(Decimal);
    expect(out.byId.get("k")).toEqual({ note: "Bidder C" });
    expect(data.rows[0].agencyName).toBe("Tessaride Collective");
  });

  it("is the identity with nobody to blind", () => {
    expect(makeBlinder([])).toBe(NO_BLINDING);
    expect(NO_BLINDING.text("Ombrevale")).toBe("Ombrevale");
  });
});
