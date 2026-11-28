import { describe, expect, it } from "vitest";
import { formatMoney, formatPct } from "./calc";
import { czkRate, czPlan } from "./calc/fixtures.test-util";
import {
  firstOfferRows,
  offerNegotiationFigures,
  parseRejectNote,
  parseReplyDate,
  parseRoundRequest,
  parseSource,
  previewRows,
  revisionReason,
  type FieldRow,
  type RevisionFact,
} from "./negotiation";

// One Czech offer on the worked-example plan (budget 10,000,000 CZK; TV 50% at reference CPM 200, online video 30% at
// 250, display 20% at 100; 25 CZK per EUR). Commission 5%, rebates retained: total = media cost × 1.05.
const plans = { CZ: czPlan() };
const fx = { CZK: czkRate };
const row = (id: string, countryCode: string | null, fieldKey: string, value: unknown, reviewStatus = "confirmed"): FieldRow => ({
  id,
  countryCode,
  fieldKey,
  value,
  reviewStatus,
});
const cpm = (amount: string) => ({ amount, currency: "CZK" });
const rows: FieldRow[] = [
  row("pm", null, "pricing_model", "commission"),
  row("rebate", null, "rebate_pass_back", { policy: "retained", passBackPct: null }),
  row("commission", "CZ", "commission", { mode: "single", tiers: [{ upTo: null, ratePct: "5" }] }),
  row("tv", "CZ", "cpm.tv", cpm("160.00"), "corrected"),
  row("ov", "CZ", "cpm.online_video", cpm("260.00")),
  row("display", "CZ", "cpm.display", cpm("90.00")),
];
const at = (day: string) => new Date(`${day}T10:00:00Z`);
// TV went 180 → 170 (confirmed first) → 160 (confirmed later).
const confirmedTv: RevisionFact[] = [
  { offerFieldId: "tv", status: "confirmed", oldValue: cpm("170.00"), newValue: cpm("160.00"), decidedAt: at("2026-11-20") },
  { offerFieldId: "tv", status: "confirmed", oldValue: cpm("180.00"), newValue: cpm("170.00"), decidedAt: at("2026-11-10") },
  { offerFieldId: "tv", status: "rejected", oldValue: cpm("160.00"), newValue: cpm("150.00"), decidedAt: at("2026-11-25") },
];
const figures = (revisions: RevisionFact[], country: string | null = null, fieldRows = rows) =>
  offerNegotiationFigures({ plans, fx, countries: ["CZ"], rows: fieldRows, revisions, country });

describe("firstOfferRows", () => {
  it("sets each revised field back to the value its earliest confirmed revision replaced", () => {
    const first = firstOfferRows(rows, confirmedTv);
    expect(first.find((r) => r.id === "tv")?.value).toEqual(cpm("180.00"));
    expect(first.filter((r) => r.id !== "tv")).toEqual(rows.filter((r) => r.id !== "tv"));
  });

  it("ignores pending and rejected revisions", () => {
    const pendingOnly: RevisionFact[] = [{ offerFieldId: "tv", status: "pending", oldValue: cpm("160.00"), newValue: cpm("150.00"), decidedAt: null }];
    expect(firstOfferRows(rows, [...pendingOnly, confirmedTv[2]])).toEqual(rows);
  });
});

describe("previewRows", () => {
  it("applies pending values as corrected, leaving the rest", () => {
    const pending: RevisionFact[] = [{ offerFieldId: "display", status: "pending", oldValue: cpm("90.00"), newValue: cpm("80.00"), decidedAt: null }];
    const preview = previewRows(rows, pending);
    expect(preview.find((r) => r.id === "display")).toMatchObject({ value: cpm("80.00"), reviewStatus: "corrected" });
    expect(preview.find((r) => r.id === "tv")).toEqual(rows.find((r) => r.id === "tv"));
  });
});

describe("offerNegotiationFigures", () => {
  it("saving = first total − current total, in EUR and as % of the first total", () => {
    // First: media 4,500,000 + 3,120,000 + 1,800,000 = 9,420,000 × 1.05 = 9,891,000 CZK = 395,640 EUR.
    // Current: TV 4,000,000 → 8,920,000 × 1.05 = 9,366,000 CZK = 374,640 EUR.
    const f = figures(confirmedTv);
    expect(f.hasConfirmed).toBe(true);
    expect(f.preview).toBeNull();
    if (!f.saving.comparable) throw new Error(f.saving.reason);
    expect(formatMoney(f.saving.firstEur, "EUR")).toBe("395,640.00 EUR");
    expect(formatMoney(f.saving.currentEur, "EUR")).toBe("374,640.00 EUR");
    expect(formatMoney(f.saving.savingEur, "EUR")).toBe("21,000.00 EUR");
    expect(formatPct(f.saving.savingPct, 2)).toBe("5.31%");
    expect(f.saving.local).toBeNull();
    expect(f.saving.formula).toBe(
      "Saving = first offer 395,640.00 EUR − current 374,640.00 EUR = 21,000.00 EUR; 21,000.00 EUR ÷ 395,640.00 EUR × 100 = 5.31%. Expected scenario.",
    );
  });

  it("in a country view uses that country's total in local currency and EUR", () => {
    const f = figures(confirmedTv, "CZ");
    if (!f.saving.comparable) throw new Error(f.saving.reason);
    expect(f.saving.local && formatMoney(f.saving.local.saving, "CZK")).toBe("525,000.00 CZK");
    expect(formatMoney(f.saving.savingEur, "EUR")).toBe("21,000.00 EUR");
    expect(f.saving.formula).toContain("Saving in Czech Republic = first offer 9,891,000.00 CZK − current 9,366,000.00 CZK = 525,000.00 CZK");
  });

  it("without confirmed revisions the first offer is the current one: zero saving", () => {
    const f = figures([]);
    expect(f.hasConfirmed).toBe(false);
    expect(f.saving.comparable && f.saving.savingEur.isZero()).toBe(true);
  });

  it("is not comparable when a total is incomplete, with the reason", () => {
    const pendingCommission = rows.map((r) => (r.id === "commission" ? { ...r, reviewStatus: "pending" } : r));
    const f = figures(confirmedTv, null, pendingCommission);
    expect(f.saving).toEqual({
      comparable: false,
      reason:
        "Not comparable. First offer: the group total is incomplete (0 of 1 countries complete). Current offer: the group total is incomplete (0 of 1 countries complete).",
    });
    expect(figures(confirmedTv, "CZ", pendingCommission).saving).toMatchObject({ comparable: false, reason: expect.stringContaining("Czech Republic is incomplete") });
  });

  it("previews pending revisions as if confirmed, changing no current total", () => {
    const pending: RevisionFact = { offerFieldId: "display", status: "pending", oldValue: cpm("90.00"), newValue: cpm("80.00"), decidedAt: null };
    const f = figures([...confirmedTv, pending]);
    // Display 1,800,000 → 1,600,000: 8,720,000 × 1.05 = 9,156,000 CZK = 366,240 EUR.
    expect(f.current.ok && formatMoney(f.current.eur, "EUR")).toBe("374,640.00 EUR");
    expect(f.preview?.pendingCount).toBe(1);
    expect(f.preview?.total.ok && formatMoney(f.preview.total.eur, "EUR")).toBe("366,240.00 EUR");
    expect(f.preview?.saving.comparable && formatMoney(f.preview.saving.savingEur, "EUR")).toBe("29,400.00 EUR");
    expect(f.saving.comparable && formatMoney(f.saving.savingEur, "EUR")).toBe("21,000.00 EUR");
  });
});

describe("form input", () => {
  const today = "2026-11-28";
  it("a round needs a request text and a date not in the future", () => {
    expect(parseRoundRequest({ requestText: "  Please review your TV CPM.  ", requestedOn: today }, today)).toEqual({
      ok: true,
      value: { requestText: "Please review your TV CPM.", requestedOn: today },
    });
    const bad = parseRoundRequest({ requestText: "", requestedOn: "2026-12-01" }, today);
    expect(bad.ok === false && Object.keys(bad.errors)).toEqual(["requestText", "requestedOn"]);
    expect(parseRoundRequest({ requestText: "Please review your TV CPM.", requestedOn: "2026-02-30" }, today).ok).toBe(false);
  });

  it("a reply cannot be dated before its request", () => {
    expect(parseReplyDate("2026-11-20", "2026-11-22", today)).toEqual({ ok: false, errors: { receivedOn: "The reply cannot be dated before the request." } });
    expect(parseReplyDate("2026-11-26", "2026-11-22", today)).toEqual({ ok: true, value: "2026-11-26" });
  });

  it("a revised figure needs a source kind and label; a rejection needs a note", () => {
    expect(parseSource({ sourceKind: "document", sourceLabel: " Revised offer, round 1, p. 1 " })).toEqual({
      ok: true,
      value: { sourceKind: "document", sourceLabel: "Revised offer, round 1, p. 1" },
    });
    expect(parseSource({ sourceKind: "email", sourceLabel: "" }).ok).toBe(false);
    expect(parseRejectNote("  ").ok).toBe(false);
    expect(parseRejectNote("Figure is for a shorter term")).toEqual({ ok: true, value: "Figure is for a shorter term" });
  });

  it("the reason written on the field names the round or the clarification", () => {
    expect(revisionReason({ roundNo: 2 }, "Revised offer, p. 3")).toBe("Revised in round 2: Revised offer, p. 3");
    expect(revisionReason({ clarification: true }, "Email of 3 Dec")).toBe("Reply to clarification: Email of 3 Dec");
  });
});
