import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { getOfferComparison } from "@/db/queries/offers";
import { getTenderHeader } from "@/db/queries/tenders";
import { offerFlagSuggestions, users } from "@/db/schema";
import { FLAG_LABELS } from "@/domain/compliance-copy";
import { flagAgreement, type Agreement } from "@/domain/flag-agreement";
import { FIELD_LABELS } from "@/domain/offer-fields";
import { FLAG_TYPES, type FlagType } from "@/domain/flags";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FlagSuggestionView = {
  id: string;
  offerId: string;
  type: FlagType;
  label: string;
  countryCode: string | null;
  quote: string | null;
  location: string | null;
  verification: "verified" | "unverified" | "not_stated";
  reason: string;
  model: string | null;
  sourceLabel: string;
  status: "pending" | "confirmed" | "dismissed";
  decisionReason: string | null;
  decidedByName: string | null;
  decidedAt: Date | null;
  /** Against the offer's current fields (D29): agrees when the code rules raise the same flag. */
  agreement: Agreement;
  /** The field the flag is about, for "correct the field" links. */
  fieldLabel: string;
};

/** Every flag suggestion of a tender's offers, keyed by offer id, with its agreement with the current fields. */
export async function getFlagSuggestions(tenderId: string): Promise<Map<string, FlagSuggestionView[]>> {
  const result = new Map<string, FlagSuggestionView[]>();
  if (!UUID.test(tenderId)) return result;
  const [tender, offers, rows] = await Promise.all([
    getTenderHeader(tenderId),
    getOfferComparison(tenderId),
    db
      .select({ s: offerFlagSuggestions, decider: users.name })
      .from(offerFlagSuggestions)
      .leftJoin(users, eq(users.id, offerFlagSuggestions.decidedBy))
      .where(eq(offerFlagSuggestions.tenderId, tenderId))
      .orderBy(asc(offerFlagSuggestions.type), asc(offerFlagSuggestions.id)),
  ]);
  if (!tender) return result;
  for (const { s, decider } of rows) {
    const offer = offers.find((o) => o.offerId === s.offerId);
    if (!offer || !(FLAG_TYPES as readonly string[]).includes(s.type)) continue;
    const type = s.type as FlagType;
    const agreement = flagAgreement({ type, countryCode: s.countryCode }, offer.fields, tender);
    const list = result.get(s.offerId) ?? [];
    list.push({
      id: s.id,
      offerId: s.offerId,
      type,
      label: FLAG_LABELS[type],
      countryCode: s.countryCode,
      quote: s.quote,
      location: s.location,
      verification: s.verification as FlagSuggestionView["verification"],
      reason: s.reason,
      model: s.model,
      sourceLabel: s.sourceLabel,
      status: s.status as FlagSuggestionView["status"],
      decisionReason: s.decisionReason,
      decidedByName: decider,
      decidedAt: s.decidedAt,
      agreement,
      fieldLabel: FIELD_LABELS[agreement.status === "disagrees" ? agreement.fieldKey : ""] ?? "",
    });
    result.set(s.offerId, list);
  }
  // Disagreements first, then by type: they are what a person must look at.
  for (const list of result.values()) list.sort((a, b) => Number(b.agreement.status === "disagrees") - Number(a.agreement.status === "disagrees"));
  return result;
}
