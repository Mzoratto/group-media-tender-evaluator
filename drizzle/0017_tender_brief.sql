ALTER TABLE "tenders" ADD COLUMN "brief_markdown" text;--> statement-breakpoint
ALTER TABLE "tenders" ADD COLUMN "brief_generated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tenders" ADD COLUMN "brief_edited" boolean DEFAULT false NOT NULL;