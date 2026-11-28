CREATE TABLE "offer_flag_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tender_id" uuid NOT NULL,
	"offer_id" uuid NOT NULL,
	"type" text NOT NULL,
	"country_code" text,
	"quote" text,
	"location" text,
	"verification" text NOT NULL,
	"reason" text NOT NULL,
	"model" text,
	"source_label" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"decision_reason" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	CONSTRAINT "offer_flag_suggestions_status_check" CHECK ("offer_flag_suggestions"."status" in ('pending', 'confirmed', 'dismissed')),
	CONSTRAINT "offer_flag_suggestions_verification_check" CHECK ("offer_flag_suggestions"."verification" in ('verified', 'unverified', 'not_stated')),
	CONSTRAINT "offer_flag_suggestions_decision_check" CHECK (("offer_flag_suggestions"."status" = 'pending') = ("offer_flag_suggestions"."decided_by" is null))
);
--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "fields_model" text;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "flags_model" text;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "flags_label" text;--> statement-breakpoint
ALTER TABLE "offers" ADD COLUMN "source" text DEFAULT 'seed' NOT NULL;--> statement-breakpoint
ALTER TABLE "offer_flag_suggestions" ADD CONSTRAINT "offer_flag_suggestions_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_flag_suggestions" ADD CONSTRAINT "offer_flag_suggestions_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_flag_suggestions" ADD CONSTRAINT "offer_flag_suggestions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "offer_flag_suggestions_offer_idx" ON "offer_flag_suggestions" USING btree ("offer_id");--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_source_check" CHECK ("offers"."source" in ('seed', 'upload', 'paste'));