import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { type Actor } from "@/db/audit";
import { createOfferFromExtraction, type CreateOfferInput } from "@/db/mutations/create-offer";
import { agencies, auditLog, llmCalls, offerDocuments, offerFields, offerFlagSuggestions, offers } from "@/db/schema";
import { recordLlmCalls } from "@/db/mutations/llm-calls";
import { getOfferLlmUsage } from "@/db/queries/llm-usage";
import { LlmProviderError } from "@/llm/anthropic";
import { metered, type LlmCall } from "@/llm/metered";
import { resolveDatabaseUrls } from "@/db/target";
import { extractText } from "@/extract";
import { extractOffer } from "@/llm/extraction";
import type { LlmProvider } from "@/llm/provider";
import { MAIN_TENDER_ID } from "../../seed/data/tender";
import { SEED_USERS } from "../../seed/data/users";

// Runs on the Neon "test" branch (the integration project points DATABASE_URL at it); removes what it creates.
resolveDatabaseUrls("test", { ...process.env, DATABASE_URL: "dev-not-used", DATABASE_URL_UNPOOLED: "dev-not-used" });

const petra = SEED_USERS.find((u) => u.key === "petra");
if (!petra) throw new Error("seed user missing");
const actor: Actor = { id: petra.id, name: petra.name };

const AGENCY_NAME = `Lumenrova Test Media ${Date.now()}`;
const TODAY = "2026-11-27";

const OFFER_TEXT = [
  "Lumenrova Media offer for the media buying tender, Poland.",
  "Pricing: a commission on media spend.",
  "Payment is due 45 days after the invoice date.",
  "Volume incentives received from media owners are retained by the agency.",
  "Quoted TV CPM in Poland: 95.00 PLN.",
].join("\n\n");

/** No network: returns fixed answers with fixed model ids, in the live provider's shape (values as JSON text). */
const fakeProvider: LlmProvider = {
  extractFields: async () => ({
    model: "fake-fields-model",
    usage: { inputTokens: 10, outputTokens: 10 },
    output: {
      fields: [
        { key: "pricing_model", countryCode: null, valueJson: JSON.stringify("commission"), quote: "a commission on media spend", location: "¶ 2" },
        { key: "payment_days", countryCode: null, valueJson: "45", quote: "Payment is due 45 days after the invoice date.", location: "¶ 3" },
        // A paraphrase: the quote is not in the document.
        { key: "rebate_pass_back", countryCode: null, valueJson: JSON.stringify({ policy: "retained", passBackPct: null }), quote: "Rebates are kept by the agency", location: "¶ 4" },
        { key: "audit_rights", countryCode: null, valueJson: "null", quote: null, location: null },
        { key: "cpm.tv", countryCode: "PL", valueJson: JSON.stringify({ amount: "95.00", currency: "PLN" }), quote: "Quoted TV CPM in Poland: 95.00 PLN.", location: "¶ 5" },
        // A country the offer does not cover: dropped by the check.
        { key: "cpm.tv", countryCode: "CZ", valueJson: JSON.stringify({ amount: "300.00", currency: "CZK" }), quote: null, location: null },
      ],
    },
  }),
  extractFlags: async () => ({
    model: "fake-flags-model",
    usage: { inputTokens: 10, outputTokens: 10 },
    output: {
      flags: [
        { type: "retained_rebate", countryCode: null, quote: "Volume incentives received from media owners are retained by the agency.", location: "¶ 4", reason: "Rebates stay with the agency." },
        { type: "missing_audit_rights", countryCode: null, quote: null, location: null, reason: "The offer does not grant audit rights." },
      ],
    },
  }),
  suggestScore: async () => {
    throw new Error("not used");
  },
};

const created: { offerIds: string[]; agencyIds: string[] } = { offerIds: [], agencyIds: [] };

afterAll(async () => {
  if (created.offerIds.length > 0) {
    // Deleting an offer keeps its calls, unlinked: remove them first.
    await db.delete(llmCalls).where(inArray(llmCalls.offerId, created.offerIds));
    await db.delete(auditLog).where(inArray(auditLog.entityId, created.offerIds));
    await db.delete(offers).where(inArray(offers.id, created.offerIds));
  }
  if (created.agencyIds.length > 0) await db.delete(agencies).where(inArray(agencies.id, created.agencyIds));
});

describe("createOfferFromExtraction", () => {
  it("stores a live extraction as a pending offer with provenance and pending flag suggestions", async () => {
    const doc = await extractText({ name: "offer.txt", bytes: new TextEncoder().encode(OFFER_TEXT) });
    const extraction = await extractOffer(fakeProvider, {
      doc,
      countries: ["PL"],
      terms: { requestedPaymentDays: 30, maxNoticeDays: 90, auditRightsRequired: true },
    });
    expect(extraction.dropped).toEqual(["cpm.tv (CZ): a country this offer does not cover"]);

    const input: CreateOfferInput = {
      tenderId: MAIN_TENDER_ID,
      agency: { kind: "new", name: AGENCY_NAME, scope: "local", homeCountry: "PL" },
      countries: ["PL"],
      receivedOn: TODAY,
      source: "paste",
      document: { fileName: "Pasted text", format: doc.format, sha256: doc.sha256, blocks: doc.blocks },
    };
    const result = await createOfferFromExtraction(input, extraction, actor);
    created.offerIds.push(result.offerId);
    const [offer] = await db.select().from(offers).where(eq(offers.id, result.offerId));
    created.agencyIds.push(offer.agencyId);

    expect(result.counts).toEqual({ fields: 5, verified: 3, unverified: 1, notStated: 1, flagSuggestions: 2, dropped: 1 });
    expect(offer).toMatchObject({
      tenderId: MAIN_TENDER_ID,
      countries: ["PL"],
      receivedOn: TODAY,
      source: "paste",
      fieldsModel: "fake-fields-model",
      flagsModel: "fake-flags-model",
      extractionLabel: `live: fake-fields-model on ${TODAY}`,
      flagsLabel: `live: fake-flags-model on ${TODAY}`,
    });
    const [agency] = await db.select().from(agencies).where(eq(agencies.id, offer.agencyId));
    expect(agency).toMatchObject({ name: AGENCY_NAME, scope: "local", homeCountry: "PL" });

    const [document] = await db.select().from(offerDocuments).where(eq(offerDocuments.offerId, offer.id));
    expect(document).toMatchObject({ fileName: "Pasted text", format: "text", sha256: doc.sha256 });
    expect(document.textBlocks).toEqual(doc.blocks);

    const fields = await db.select().from(offerFields).where(eq(offerFields.offerId, offer.id));
    expect(fields.every((f) => f.reviewStatus === "pending" && f.reviewedBy === null)).toBe(true);
    const byKey = new Map(fields.map((f) => [`${f.fieldKey}|${f.countryCode}`, f]));
    expect(byKey.get("payment_days|null")).toMatchObject({ value: 45, extractedValue: 45, verification: "verified", sourceLocation: "¶ 3" });
    expect(byKey.get("rebate_pass_back|null")).toMatchObject({ verification: "unverified", sourceQuote: "Rebates are kept by the agency" });
    expect(byKey.get("audit_rights|null")).toMatchObject({ value: null, verification: "not_stated" });
    expect(byKey.get("cpm.tv|PL")?.value).toEqual({ amount: "95.00", currency: "PLN" });
    expect(byKey.has("cpm.tv|CZ")).toBe(false);

    const suggestions = await db.select().from(offerFlagSuggestions).where(eq(offerFlagSuggestions.offerId, offer.id));
    expect(suggestions.map((s) => [s.type, s.verification, s.status]).sort()).toEqual([
      ["missing_audit_rights", "not_stated", "pending"],
      ["retained_rebate", "verified", "pending"],
    ]);
    expect(suggestions.every((s) => s.model === "fake-flags-model" && s.sourceLabel === `live: fake-flags-model on ${TODAY}` && s.decidedBy === null)).toBe(true);

    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, offer.id));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity: "offer", field: "created", tenderId: MAIN_TENDER_ID, userId: actor.id });
    expect(audit[0].newValue).toMatchObject({ fields: 5, flagSuggestions: 2, fieldsModel: "fake-fields-model", flagsModel: "fake-flags-model" });

    // One offer per agency and tender: the same agency again is refused with a clear message, and nothing is added.
    await expect(
      createOfferFromExtraction({ ...input, agency: { kind: "existing", id: offer.agencyId } }, extraction, actor),
    ).rejects.toThrow(`${AGENCY_NAME} already has an offer in this tender`);
    expect(await db.select({ id: offers.id }).from(offers).where(eq(offers.agencyId, offer.agencyId))).toHaveLength(1);
  });

  it("refuses countries a local agency does not cover, before writing anything", async () => {
    const doc = await extractText({ name: "offer.txt", bytes: new TextEncoder().encode(OFFER_TEXT) });
    const extraction = await extractOffer(fakeProvider, { doc, countries: ["PL", "CZ"], terms: { requestedPaymentDays: 30, maxNoticeDays: 90, auditRightsRequired: true } });
    const name = `${AGENCY_NAME} B`;
    await expect(
      createOfferFromExtraction(
        {
          tenderId: MAIN_TENDER_ID,
          agency: { kind: "new", name, scope: "local", homeCountry: "PL" },
          countries: ["PL", "CZ"],
          receivedOn: TODAY,
          source: "paste",
          document: { fileName: "Pasted text", format: doc.format, sha256: doc.sha256, blocks: doc.blocks },
        },
        extraction,
        actor,
      ),
    ).rejects.toThrow("A local agency covers its home country only (Poland).");
    expect(await db.select().from(agencies).where(eq(agencies.name, name))).toEqual([]);
  });

  it("records every call that used tokens with its model, and totals them per model for the offer", async () => {
    const doc = await extractText({ name: "offer.txt", bytes: new TextEncoder().encode(OFFER_TEXT) });
    const calls: LlmCall[] = [];
    const provider = metered(
      {
        ...fakeProvider,
        // The answer arrived (tokens used) but was unusable; then a request the provider refused (no usage).
        suggestScore: async () => {
          if (calls.some((c) => c.purpose === "suggest_score")) throw new LlmProviderError("Extraction failed (provider error)");
          throw new LlmProviderError("not JSON", { model: "fake-fields-model", usage: { inputTokens: 7, outputTokens: 3 } });
        },
      },
      (call) => calls.push(call),
    );
    const extraction = await extractOffer(provider, { doc, countries: ["PL"], terms: { requestedPaymentDays: 30, maxNoticeDays: 90, auditRightsRequired: true } });
    const suggestInput = { criterion: { name: "Strategy", description: "" }, agencyName: "x", fields: [] };
    await expect(provider.suggestScore(suggestInput)).rejects.toThrow("not JSON");
    await expect(provider.suggestScore(suggestInput)).rejects.toThrow("provider error");

    const result = await createOfferFromExtraction(
      {
        tenderId: MAIN_TENDER_ID,
        agency: { kind: "new", name: `${AGENCY_NAME} C`, scope: "local", homeCountry: "PL" },
        countries: ["PL"],
        receivedOn: TODAY,
        source: "paste",
        document: { fileName: "Pasted text", format: doc.format, sha256: doc.sha256, blocks: doc.blocks },
      },
      extraction,
      actor,
    );
    created.offerIds.push(result.offerId);
    const [offer] = await db.select().from(offers).where(eq(offers.id, result.offerId));
    created.agencyIds.push(offer.agencyId);
    await recordLlmCalls({ tenderId: MAIN_TENDER_ID, offerId: result.offerId, userId: actor.id }, calls);

    expect(await getOfferLlmUsage(result.offerId)).toEqual([
      { model: "fake-fields-model", purposes: ["fields", "suggest_score"], calls: 2, failed: 1, inputTokens: 17, outputTokens: 13 },
      { model: "fake-flags-model", purposes: ["flags"], calls: 1, failed: 0, inputTokens: 10, outputTokens: 10 },
    ]);
  });
});
