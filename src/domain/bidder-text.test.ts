import { beforeAll, describe, expect, it } from "vitest";
import { loadSeedOffers, type LoadedOffer } from "../../seed/data/saved-offers";
import { MAIN_TENDER_ID, SEED_COUNTRY_PLANS, SEED_FX, SEED_TENDER_TERMS } from "../../seed/data/tender";
import { checkBidderText, numbersIn, type TextContext } from "./bidder-text";

// The request-text check (slice 12) on the seeded main tender's four offers.

let offers: LoadedOffer[];
let ctx: TextContext;
const byName = (name: string) => {
  const o = offers.find((x) => x.agency.name.startsWith(name));
  if (!o) throw new Error(`seed offer ${name} missing`);
  return o;
};
const field = (o: LoadedOffer, key: string, country: string | null = null) => o.fields.find((f) => f.fieldKey === key && f.countryCode === country);

beforeAll(async () => {
  offers = (await loadSeedOffers()).filter((o) => o.tenderId === MAIN_TENDER_ID);
  ctx = {
    bidders: offers.map((o) => ({
      offerId: o.offer.id,
      agencyName: o.agency.name,
      fields: o.fields.map((f) => ({ fieldKey: f.fieldKey, countryCode: f.countryCode, values: [f.value, f.extractedValue], sourceQuote: f.sourceQuote })),
      documentText: o.document.textBlocks.map((b) => b.text),
    })),
    tenderFigures: [
      ...(Object.values(SEED_TENDER_TERMS) as unknown[]).filter((v): v is string | number => typeof v === "string" || typeof v === "number").map(String),
      ...SEED_COUNTRY_PLANS.flatMap((p) => [p.budget, ...Object.values(p.split)]),
      ...SEED_FX.map((f) => f.ratePerEur),
    ],
    tenderTexts: ["2027 group media buying for a multi-market brand campaign"],
  };
});

describe("checkBidderText on the seeded offers", () => {
  it("blocks another bidder's commission rate and says whose figure it is", () => {
    const ombrevale = byName("Ombrevale");
    const tessaride = byName("Tessaride");
    const tiers = (field(ombrevale, "commission", "CZ")?.value as { tiers: { ratePct: string }[] } | null)?.tiers;
    expect(tiers?.[0].ratePct).toBe("4.5");
    const blocked = checkBidderText("Could you match a commission of 4.5% on media in Poland?", [tessaride.offer.id], ctx);
    expect(blocked).toContainEqual({ kind: "figure", text: "4.5", agencyName: ombrevale.agency.name, detail: "Commission, Czech Republic" });
  });

  it("blocks another bidder's name, in full or by its distinctive first word", () => {
    const wrzosmark = byName("Wrzosmark");
    expect(checkBidderText("Ombrevale Media Network offered better terms.", [wrzosmark.offer.id], ctx).map((b) => [b.kind, b.text])).toContainEqual([
      "agency_name",
      "Ombrevale Media Network",
    ]);
    expect(checkBidderText("Another agency, ombrevale, offered better terms.", [wrzosmark.offer.id], ctx).map((b) => b.kind)).toEqual(["agency_name"]);
  });

  it("blocks a passage copied from another bidder's document, and allows the recipient's own wording", () => {
    const ombrevale = byName("Ombrevale");
    const oltenvia = byName("Oltenvia");
    // Clause 7.4 of Ombrevale's document (the retained rebate), in no other offer.
    const excerpt = "Volume-related incentives received from media owners are retained by the Agency as remuneration";
    expect(ombrevale.document.textBlocks.some((b) => b.text.includes(excerpt))).toBe(true);
    expect(oltenvia.document.textBlocks.some((b) => b.text.includes("retained by the Agency"))).toBe(false);
    const blocked = checkBidderText(`Please confirm: ${excerpt}`, [oltenvia.offer.id], ctx);
    expect(blocked.filter((b) => b.kind === "passage").map((b) => b.agencyName)).toEqual([ombrevale.agency.name]);
    expect(checkBidderText(`Please confirm: ${excerpt}`, [ombrevale.offer.id], ctx).filter((b) => b.kind === "passage")).toEqual([]);
  });

  it("allows the recipient's own figures", () => {
    const ombrevale = byName("Ombrevale");
    expect(checkBidderText("Your first tier is 4.5% up to the local equivalent of the threshold; could it be lower?", [ombrevale.offer.id], ctx)).toEqual([]);
  });

  it("allows the tender's own figures even when another bidder quoted the same number", () => {
    const oltenvia = byName("Oltenvia");
    const sixtyQuotedByAnother = offers.some((o) => o.offer.id !== oltenvia.offer.id && o.fields.some((f) => f.fieldKey === "payment_days" && f.value === 60));
    // Preconditions: another bidder quoted 60 days, and the tender itself requests 60 days.
    expect(sixtyQuotedByAnother).toBe(true);
    expect(SEED_TENDER_TERMS.requestedPaymentDays).toBe(60);
    expect(checkBidderText("Our requested payment terms are 60 days. Could you confirm them?", [oltenvia.offer.id], ctx)).toEqual([]);
  });

  it("does not treat dates and years as figures", () => {
    const tessaride = byName("Tessaride");
    expect(checkBidderText("Please reply by 15 December 2026 (2026-12-15).", [tessaride.offer.id], ctx)).toEqual([]);
  });

  it("lets a clean request through", () => {
    const tessaride = byName("Tessaride");
    expect(checkBidderText("Please state your payment terms in days and confirm your notice period.", [tessaride.offer.id], ctx)).toEqual([]);
  });

  it("blocks every bidder's figures in a text sent to all bidders", () => {
    const all = offers.map((o) => o.offer.id);
    const ombrevale = byName("Ombrevale");
    // Sent to every bidder, nobody's figures are "own": the 4.5% belongs to a recipient but reveals it to the others.
    // The caller passes no recipients for a message to all, so every bidder counts as another bidder.
    expect(checkBidderText("A commission of 4.5% was offered.", [], ctx).map((b) => b.agencyName)).toEqual([ombrevale.agency.name]);
    expect(checkBidderText("A commission of 4.5% was offered.", all, ctx)).toEqual([]);
  });
});

describe("numbersIn", () => {
  it("reads separators both ways and skips dates, years and codes", () => {
    const vals = (t: string) => numbersIn(t).map((n) => n.values.map((v) => v.toString()).sort());
    expect(vals("1,200 and 4,5 and 1 200 000 and 4.300")).toEqual([["1.2", "1200"], ["4.5"], ["1200000"], ["4.3", "4300"]]);
    expect(vals("on 2026-12-15, 15.12.2026, 3 March and in 2027")).toEqual([]);
    expect(vals("CPM2 and A4 sheets")).toEqual([]);
  });
});
