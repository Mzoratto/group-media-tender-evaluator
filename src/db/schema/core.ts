import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { json } from "./json";

// Money and rates are numeric columns read as strings (decimal.js in code). Never float columns.

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    title: text("title").notNull(),
    role: text("role").notNull(),
    canApprove: boolean("can_approve").notNull().default(false),
    /** The user the role switcher starts with when no (valid) cookie is set. */
    isDefault: boolean("is_default").notNull().default(false),
    /** D42: a local user's country; tenders open in that country view. Null for group users. */
    homeCountry: text("home_country"),
  },
  (t) => [
    check("users_role_check", sql`${t.role} in ('procurement', 'marketing', 'media', 'brand_crm', 'legal')`),
    check("users_home_country_check", sql`${t.homeCountry} in ('CZ', 'SK', 'PL', 'RO', 'HR', 'ME', 'LT')`),
  ],
);

export const tenders = pgTable(
  "tenders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** D49: stored, clearly fictional reference `DEMO-<year>-<nn>`; seeded now, set by the tender form later. */
    reference: text("reference").notNull().unique(),
    title: text("title").notNull(),
    type: text("type").notNull(),
    category: text("category").notNull(),
    status: text("status").notNull().default("draft"),
    /** D22: sample tenders never count in dashboard, reports, savings or the benchmark database. */
    isSample: boolean("is_sample").notNull().default(false),
    contractMonths: integer("contract_months").notNull(),
    requestedPaymentDays: integer("requested_payment_days").notNull(),
    maxNoticeDays: integer("max_notice_days").notNull(),
    auditRightsRequired: boolean("audit_rights_required").notNull(),
    savingsBaselineEur: numeric("savings_baseline_eur", { precision: 18, scale: 2 }),
    savingsBaselineLabel: text("savings_baseline_label"),
    scenarioLowPct: numeric("scenario_low_pct", { precision: 5, scale: 2 }).notNull().default("-20"),
    scenarioHighPct: numeric("scenario_high_pct", { precision: 5, scale: 2 }).notNull().default("20"),
    coordinationCostEur: numeric("coordination_cost_eur", { precision: 18, scale: 2 }).notNull().default("0"),
    /** D24: below this difference (%) two options are "effectively equal" and no winner is named. */
    nearTieTolerancePct: numeric("near_tie_tolerance_pct", { precision: 5, scale: 2 }).notNull().default("1"),
    /** Score near-ties: below this difference (points) two options are "effectively equal on score". */
    scoreTolerancePoints: numeric("score_tolerance_points", { precision: 4, scale: 2 }).notNull().default("1"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Slice 08: the draft brief (markdown), from the fixed template (D9), then edited by the buyer. */
    briefMarkdown: text("brief_markdown"),
    briefGeneratedAt: timestamp("brief_generated_at", { withTimezone: true }),
    /** True once the buyer saved changes to the generated draft: regenerating then asks before overwriting. */
    briefEdited: boolean("brief_edited").notNull().default(false),
    /** D53 (DS3): set by procurement, audited. While on and scores are open, quality scorers see "Bidder A".."Bidder D". */
    blindMode: boolean("blind_mode").notNull().default(false),
    /** D54 (DS3): quality scores locked by procurement (audited); no score changes while set. Both set or both null. */
    scoresLockedAt: timestamp("scores_locked_at", { withTimezone: true }),
    scoresLockedBy: uuid("scores_locked_by").references(() => users.id),
  },
  (t) => [
    check("tenders_type_check", sql`${t.type} in ('rfq', 'rfp', 'pitch_brief')`),
    check(
      "tenders_category_check",
      sql`${t.category} in ('media_buying', 'creative', 'production', 'sponsorship', 'crm_tooling')`,
    ),
    // The stored stage stops at evaluation; "award approved" is derived from the memo's approval.
    check("tenders_status_check", sql`${t.status} in ('draft', 'open', 'evaluation')`),
    check("tenders_reference_check", sql`${t.reference} ~ '^DEMO-[0-9]{4}-[0-9]{2}$'`),
    check("tenders_scores_lock_check", sql`(${t.scoresLockedAt} is null) = (${t.scoresLockedBy} is null)`),
  ],
);

export const tenderCountries = pgTable(
  "tender_countries",
  {
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    countryCode: text("country_code").notNull(),
    currency: text("currency").notNull(),
    annualBudgetLocal: numeric("annual_budget_local", { precision: 18, scale: 2 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenderId, t.countryCode] }),
    check("tender_countries_budget_check", sql`${t.annualBudgetLocal} > 0`),
  ],
);

export const tenderChannelSplits = pgTable(
  "tender_channel_splits",
  {
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    countryCode: text("country_code").notNull(),
    channel: text("channel").notNull(),
    pct: numeric("pct", { precision: 5, scale: 2 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenderId, t.countryCode, t.channel] }),
    check("tender_channel_splits_pct_check", sql`${t.pct} >= 0 and ${t.pct} <= 100`),
  ],
);

export const tenderFxRates = pgTable(
  "tender_fx_rates",
  {
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    currency: text("currency").notNull(),
    ratePerEur: numeric("rate_per_eur", { precision: 18, scale: 6 }).notNull(),
    rateDate: date("rate_date").notNull(),
    sourceLabel: text("source_label").notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenderId, t.currency] }), check("tender_fx_rates_rate_check", sql`${t.ratePerEur} > 0`)],
);

export const tenderReferenceCpms = pgTable(
  "tender_reference_cpms",
  {
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    countryCode: text("country_code").notNull(),
    channel: text("channel").notNull(),
    cpmLocal: numeric("cpm_local", { precision: 18, scale: 4 }),
    sourceYear: integer("source_year"),
    sampleSize: integer("sample_size").notNull(),
    overrideCpmLocal: numeric("override_cpm_local", { precision: 18, scale: 4 }),
  },
  (t) => [primaryKey({ columns: [t.tenderId, t.countryCode, t.channel] })],
);

export const benchmarkRecords = pgTable(
  "benchmark_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    metric: text("metric").notNull(),
    /** Null = group level (a fee quoted once for the group, or a network's rate card). */
    countryCode: text("country_code"),
    channel: text("channel"),
    role: text("role"),
    year: integer("year").notNull(),
    /** CPM or day rate in `currency`; commission and fees in % of media cost (D39). */
    value: numeric("value", { precision: 18, scale: 4 }).notNull(),
    currency: text("currency"),
    /** fee_pct: the annual fee in `currency`, kept beside its share of media cost. */
    amount: numeric("amount", { precision: 18, scale: 4 }),
    /** commission_pct: the headline (first-tier) rate the offer states. */
    headlinePct: numeric("headline_pct", { precision: 9, scale: 4 }),
    /** commission_pct: `value` is the effective rate at the expected volume, or the headline rate. */
    rateBasis: text("rate_basis"),
    kind: text("kind").notNull(),
    sourceLabel: text("source_label").notNull(),
    /** Set for `quoted` records fed from a confirmed or corrected offer field (slice 07); null for seed records. */
    sourceOfferFieldId: uuid("source_offer_field_id").references((): AnyPgColumn => offerFields.id, { onDelete: "cascade" }),
    recordedOn: date("recorded_on").notNull(),
  },
  (t) => [
    check("benchmark_records_metric_check", sql`${t.metric} in ('cpm', 'commission_pct', 'fee_pct', 'day_rate')`),
    check("benchmark_records_rate_basis_check", sql`${t.rateBasis} in ('effective', 'headline')`),
    check("benchmark_records_kind_check", sql`${t.kind} in ('quoted', 'contracted')`),
    index("benchmark_records_lookup_idx").on(t.metric, t.countryCode, t.channel, t.role, t.year),
    // One record per offer field (per role for a rate card): re-confirming replaces it instead of adding one.
    uniqueIndex("benchmark_records_source_unique")
      .on(t.sourceOfferFieldId, sql`coalesce(${t.role}, '')`)
      .where(sql`${t.sourceOfferFieldId} is not null`),
  ],
);

export const agencies = pgTable(
  "agencies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    scope: text("scope").notNull(),
    homeCountry: text("home_country"),
  },
  (t) => [check("agencies_scope_check", sql`${t.scope} in ('group', 'local')`)],
);

export const offers = pgTable(
  "offers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenderId: uuid("tender_id")
      .notNull()
      .references(() => tenders.id, { onDelete: "cascade" }),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id),
    countries: text("countries").array().notNull(),
    receivedOn: date("received_on").notNull(),
    /** Where the fields came from, as shown on screen ("saved (hand-prepared)", "live: claude-… on …"). */
    extractionLabel: text("extraction_label").notNull(),
    /** D28: the model that produced the fields and the one that produced the flag suggestions; null when none did. */
    fieldsModel: text("fields_model"),
    flagsModel: text("flags_model"),
    /** Where the flag suggestions came from; null when there are none (flags then come from the code rules only). */
    flagsLabel: text("flags_label"),
    /** seed: seeded demo offer; upload or paste: created in live mode (slice 09). */
    source: text("source").notNull().default("seed"),
  },
  (t) => [
    unique("offers_tender_agency_unique").on(t.tenderId, t.agencyId),
    check("offers_source_check", sql`${t.source} in ('seed', 'upload', 'paste')`),
  ],
);

/** The offer document as text (D19): the file bytes are not stored, only located text blocks. */
export const offerDocuments = pgTable(
  "offer_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    offerId: uuid("offer_id")
      .notNull()
      .unique()
      .references(() => offers.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    format: text("format").notNull(),
    sha256: text("sha256").notNull(),
    /** `{ location, text }[]`: "p. 3", "¶ 12" or "Sheet!B4". */
    textBlocks: json("text_blocks").notNull(),
  },
  (t) => [check("offer_documents_format_check", sql`${t.format} in ('pdf', 'docx', 'xlsx', 'text')`)],
);

export const offerFields = pgTable(
  "offer_fields",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offers.id, { onDelete: "cascade" }),
    /** Null = stated at group level. */
    countryCode: text("country_code"),
    fieldKey: text("field_key").notNull(),
    /** Current value, used by every calculation. SQL NULL = not stated. */
    value: json("value"),
    /** What the extraction returned; kept unchanged when a person corrects `value`. */
    extractedValue: json("extracted_value"),
    sourceQuote: text("source_quote"),
    sourceLocation: text("source_location"),
    /** Code's quote check (D19): verified, unverified (quote not in the document) or not_stated. */
    verification: text("verification").notNull(),
    reviewStatus: text("review_status").notNull().default("pending"),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    correctionReason: text("correction_reason"),
  },
  (t) => [
    unique("offer_fields_offer_country_key_unique").on(t.offerId, t.countryCode, t.fieldKey).nullsNotDistinct(),
    check("offer_fields_review_status_check", sql`${t.reviewStatus} in ('pending', 'confirmed', 'corrected')`),
    check("offer_fields_verification_check", sql`${t.verification} in ('verified', 'unverified', 'not_stated')`),
    check(
      "offer_fields_correction_reason_check",
      sql`${t.reviewStatus} <> 'corrected' or length(trim(${t.correctionReason})) > 0`,
    ),
  ],
);
