import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { getOfferComparison, type OfferSummary } from "@/db/queries/offers";
import { getTenderHeader } from "@/db/queries/tenders";
import { checklistItems, reviewItems, users } from "@/db/schema";
import { countryOrder } from "@/domain/countries";
import { computeFlags, type Flag, type RequestedTerms } from "@/domain/flags";
import { reviewState, type Snapshot } from "@/domain/review-snapshot";

export type ReviewView = {
  status: "needs_legal_review" | "reviewed_by_legal";
  /** `outdated`: Legal reviewed an earlier value or text; the item is open again. */
  state: "needs_review" | "reviewed" | "outdated";
  note: string | null;
  updatedByName: string;
  updatedAt: Date;
};
export type FlagView = Flag & { key: string; review: ReviewView | null };

/** True while something waits for Legal: sent to Legal, or reviewed for an earlier value. */
export const waitsForLegal = (review: ReviewView | null): boolean => review !== null && review.state !== "reviewed";
export type ChecklistItemView = {
  id: string;
  countryCode: string;
  topic: "gambling_advertising" | "sponsorship";
  text: string;
  isPlaceholder: boolean;
  archived: boolean;
  updatedByName: string;
  updatedAt: Date;
};
export type OfferCompliance = {
  offerId: string;
  agencyName: string;
  countries: string[];
  flags: FlagView[];
  checklist: (ChecklistItemView & { review: ReviewView | null })[];
};

/** Flags are computed, so a flag is addressed by type and scope. */
export const flagKey = (flag: Pick<Flag, "type" | "countryCode">): string => `${flag.type}:${flag.countryCode ?? "group"}`;

type ReviewRow = { offerId: string; subjectType: string; subjectKey: string; snapshot: Snapshot } & Omit<ReviewView, "state">;

export async function getReviewItems(tenderId: string): Promise<ReviewRow[]> {
  const rows = await db
    .select({ r: reviewItems, name: users.name })
    .from(reviewItems)
    .innerJoin(users, eq(users.id, reviewItems.updatedBy))
    .where(eq(reviewItems.tenderId, tenderId));
  return rows.map(({ r, name }) => ({
    offerId: r.offerId,
    subjectType: r.subjectType,
    subjectKey: r.subjectKey,
    status: r.status as ReviewView["status"],
    snapshot: { value: r.reviewedValue ?? null, quote: r.reviewedQuote },
    note: r.note,
    updatedByName: name,
    updatedAt: r.updatedAt,
  }));
}

function reviewFor(reviews: ReviewRow[], offerId: string, subjectType: string, subjectKey: string, current: Snapshot): ReviewView | null {
  const r = reviews.find((x) => x.offerId === offerId && x.subjectType === subjectType && x.subjectKey === subjectKey);
  if (!r) return null;
  const state = reviewState(r, current);
  return { status: r.status, state: state === "none" ? "needs_review" : state, note: r.note, updatedByName: r.updatedByName, updatedAt: r.updatedAt };
}

/** The fact behind a flag: its source field's current value and the quote. */
export function flagSnapshot(offer: Pick<OfferSummary, "fields">, flag: Pick<Flag, "sourceFieldId" | "quote">): Snapshot {
  const field = offer.fields.find((f) => f.id === flag.sourceFieldId);
  return { value: field?.value ?? null, quote: flag.quote };
}

/** The fact behind a checklist item: its text. */
export const checklistSnapshot = (item: { text: string }): Snapshot => ({ value: null, quote: item.text });

/** One offer's flags from its current field values, each with its Legal review status. */
export function offerFlags(offer: OfferSummary, terms: RequestedTerms, reviews: ReviewRow[]): FlagView[] {
  return computeFlags(offer.fields, terms).map((f) => {
    const key = flagKey(f);
    return { ...f, key, review: reviewFor(reviews, offer.offerId, "flag", key, flagSnapshot(offer, f)) };
  });
}

const itemColumns = {
  id: checklistItems.id,
  countryCode: checklistItems.countryCode,
  topic: checklistItems.topic,
  text: checklistItems.text,
  isPlaceholder: checklistItems.isPlaceholder,
  archived: checklistItems.archived,
  updatedByName: users.name,
  updatedAt: checklistItems.updatedAt,
};

export async function getChecklist(countryCode: string, includeArchived: boolean): Promise<ChecklistItemView[]> {
  const where = includeArchived
    ? eq(checklistItems.countryCode, countryCode)
    : and(eq(checklistItems.countryCode, countryCode), eq(checklistItems.archived, false));
  const rows = await db
    .select(itemColumns)
    .from(checklistItems)
    .innerJoin(users, eq(users.id, checklistItems.updatedBy))
    .where(where)
    .orderBy(asc(checklistItems.topic), asc(checklistItems.archived), asc(checklistItems.text));
  return rows as ChecklistItemView[];
}

/** Everything the compliance page needs. Null for an unknown tender. */
export async function getTenderCompliance(tenderId: string): Promise<{ offers: OfferCompliance[] } | null> {
  const tender = await getTenderHeader(tenderId);
  if (!tender) return null;
  const [offers, reviews] = await Promise.all([getOfferComparison(tenderId), getReviewItems(tenderId)]);
  const countries = [...new Set(offers.flatMap((o) => o.countries))];
  const items =
    countries.length === 0
      ? []
      : ((await db
          .select(itemColumns)
          .from(checklistItems)
          .innerJoin(users, eq(users.id, checklistItems.updatedBy))
          .where(and(inArray(checklistItems.countryCode, countries), eq(checklistItems.archived, false)))
          .orderBy(asc(checklistItems.topic), asc(checklistItems.text))) as ChecklistItemView[]);

  return {
    offers: offers.map((o) => ({
      offerId: o.offerId,
      agencyName: o.agencyName,
      countries: o.countries,
      flags: offerFlags(o, tender, reviews),
      checklist: items
        .filter((i) => o.countries.includes(i.countryCode))
        .sort((a, b) => countryOrder(a.countryCode) - countryOrder(b.countryCode))
        .map((i) => ({ ...i, review: reviewFor(reviews, o.offerId, "checklist_item", i.id, checklistSnapshot(i)) })),
    })),
  };
}
