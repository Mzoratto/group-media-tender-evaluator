CREATE TABLE "offer_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"format" text NOT NULL,
	"sha256" text NOT NULL,
	"text_blocks" jsonb NOT NULL,
	CONSTRAINT "offer_documents_offer_id_unique" UNIQUE("offer_id"),
	CONSTRAINT "offer_documents_format_check" CHECK ("offer_documents"."format" in ('pdf', 'docx', 'xlsx', 'text'))
);
--> statement-breakpoint
ALTER TABLE "offer_fields" ADD COLUMN "extracted_value" jsonb;--> statement-breakpoint
ALTER TABLE "offer_fields" ADD COLUMN "source_quote" text;--> statement-breakpoint
ALTER TABLE "offer_fields" ADD COLUMN "source_location" text;--> statement-breakpoint
-- Existing rows (slice 01/02 seed) carry no quote, so they start as unverified; the seed rewrites them.
ALTER TABLE "offer_fields" ADD COLUMN "verification" text DEFAULT 'unverified' NOT NULL;--> statement-breakpoint
ALTER TABLE "offer_fields" ALTER COLUMN "verification" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "offer_fields" ADD COLUMN "correction_reason" text;--> statement-breakpoint
ALTER TABLE "offer_documents" ADD CONSTRAINT "offer_documents_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offer_fields" ADD CONSTRAINT "offer_fields_verification_check" CHECK ("offer_fields"."verification" in ('verified', 'unverified', 'not_stated'));--> statement-breakpoint
ALTER TABLE "offer_fields" ADD CONSTRAINT "offer_fields_correction_reason_check" CHECK ("offer_fields"."review_status" <> 'corrected' or length(trim("offer_fields"."correction_reason")) > 0);