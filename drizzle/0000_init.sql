CREATE TABLE "agencies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"scope" text NOT NULL,
	"home_country" text,
	CONSTRAINT "agencies_name_unique" UNIQUE("name"),
	CONSTRAINT "agencies_scope_check" CHECK ("agencies"."scope" in ('group', 'local'))
);
--> statement-breakpoint
CREATE TABLE "benchmark_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"metric" text NOT NULL,
	"country_code" text NOT NULL,
	"channel" text,
	"role" text,
	"year" integer NOT NULL,
	"value" numeric(18, 4) NOT NULL,
	"currency" text,
	"kind" text NOT NULL,
	"source_label" text NOT NULL,
	"source_offer_field_id" uuid,
	"recorded_on" date NOT NULL,
	CONSTRAINT "benchmark_records_metric_check" CHECK ("benchmark_records"."metric" in ('cpm', 'commission_pct', 'fee_annual', 'day_rate')),
	CONSTRAINT "benchmark_records_kind_check" CHECK ("benchmark_records"."kind" in ('quoted', 'contracted'))
);
--> statement-breakpoint
CREATE TABLE "offer_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"country_code" text,
	"field_key" text NOT NULL,
	"value" jsonb,
	"review_status" text DEFAULT 'pending' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "offer_fields_offer_country_key_unique" UNIQUE NULLS NOT DISTINCT("offer_id","country_code","field_key"),
	CONSTRAINT "offer_fields_review_status_check" CHECK ("offer_fields"."review_status" in ('pending', 'confirmed', 'corrected'))
);
--> statement-breakpoint
CREATE TABLE "offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tender_id" uuid NOT NULL,
	"agency_id" uuid NOT NULL,
	"countries" text[] NOT NULL,
	"received_on" date NOT NULL,
	"extraction_label" text NOT NULL,
	CONSTRAINT "offers_tender_agency_unique" UNIQUE("tender_id","agency_id")
);
--> statement-breakpoint
CREATE TABLE "tender_channel_splits" (
	"tender_id" uuid NOT NULL,
	"country_code" text NOT NULL,
	"channel" text NOT NULL,
	"pct" numeric(5, 2) NOT NULL,
	CONSTRAINT "tender_channel_splits_tender_id_country_code_channel_pk" PRIMARY KEY("tender_id","country_code","channel"),
	CONSTRAINT "tender_channel_splits_pct_check" CHECK ("tender_channel_splits"."pct" >= 0 and "tender_channel_splits"."pct" <= 100)
);
--> statement-breakpoint
CREATE TABLE "tender_countries" (
	"tender_id" uuid NOT NULL,
	"country_code" text NOT NULL,
	"currency" text NOT NULL,
	"annual_budget_local" numeric(18, 2) NOT NULL,
	CONSTRAINT "tender_countries_tender_id_country_code_pk" PRIMARY KEY("tender_id","country_code"),
	CONSTRAINT "tender_countries_budget_check" CHECK ("tender_countries"."annual_budget_local" > 0)
);
--> statement-breakpoint
CREATE TABLE "tender_fx_rates" (
	"tender_id" uuid NOT NULL,
	"currency" text NOT NULL,
	"rate_per_eur" numeric(18, 6) NOT NULL,
	"rate_date" date NOT NULL,
	"source_label" text NOT NULL,
	CONSTRAINT "tender_fx_rates_tender_id_currency_pk" PRIMARY KEY("tender_id","currency"),
	CONSTRAINT "tender_fx_rates_rate_check" CHECK ("tender_fx_rates"."rate_per_eur" > 0)
);
--> statement-breakpoint
CREATE TABLE "tender_reference_cpms" (
	"tender_id" uuid NOT NULL,
	"country_code" text NOT NULL,
	"channel" text NOT NULL,
	"cpm_local" numeric(18, 4),
	"source_year" integer,
	"sample_size" integer NOT NULL,
	"override_cpm_local" numeric(18, 4),
	CONSTRAINT "tender_reference_cpms_tender_id_country_code_channel_pk" PRIMARY KEY("tender_id","country_code","channel")
);
--> statement-breakpoint
CREATE TABLE "tenders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"type" text NOT NULL,
	"category" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"contract_months" integer NOT NULL,
	"requested_payment_days" integer NOT NULL,
	"max_notice_days" integer NOT NULL,
	"audit_rights_required" boolean NOT NULL,
	"savings_baseline_eur" numeric(18, 2),
	"savings_baseline_label" text,
	"scenario_low_pct" numeric(5, 2) DEFAULT '-20' NOT NULL,
	"scenario_high_pct" numeric(5, 2) DEFAULT '20' NOT NULL,
	"coordination_cost_eur" numeric(18, 2) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenders_type_check" CHECK ("tenders"."type" in ('rfq', 'rfp', 'pitch_brief')),
	CONSTRAINT "tenders_category_check" CHECK ("tenders"."category" in ('media_buying', 'creative', 'production', 'sponsorship', 'crm_tooling')),
	CONSTRAINT "tenders_status_check" CHECK ("tenders"."status" in ('draft', 'open', 'evaluation', 'recommended', 'approved'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"title" text NOT NULL,
	"role" text NOT NULL,
	"can_approve" boolean DEFAULT false NOT NULL,
	CONSTRAINT "users_role_check" CHECK ("users"."role" in ('procurement', 'marketing', 'media', 'brand_crm', 'legal'))
);
--> statement-breakpoint
ALTER TABLE "offer_fields" ADD CONSTRAINT "offer_fields_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_fields" ADD CONSTRAINT "offer_fields_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tender_channel_splits" ADD CONSTRAINT "tender_channel_splits_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tender_countries" ADD CONSTRAINT "tender_countries_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tender_fx_rates" ADD CONSTRAINT "tender_fx_rates_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tender_reference_cpms" ADD CONSTRAINT "tender_reference_cpms_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "benchmark_records_lookup_idx" ON "benchmark_records" USING btree ("metric","country_code","channel","year");