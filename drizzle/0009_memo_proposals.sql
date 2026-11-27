CREATE TABLE "memo_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tender_id" uuid NOT NULL,
	"option_id" text NOT NULL,
	"option_label" text NOT NULL,
	"reasons" text NOT NULL,
	"proposed_by" uuid NOT NULL,
	"proposed_by_name" text NOT NULL,
	"proposed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memo_proposals_reasons_check" CHECK (length("memo_proposals"."reasons") between 10 and 3000)
);
--> statement-breakpoint
ALTER TABLE "memo_proposals" ADD CONSTRAINT "memo_proposals_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_proposals" ADD CONSTRAINT "memo_proposals_proposed_by_users_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "memo_proposals_tender_idx" ON "memo_proposals" USING btree ("tender_id","proposed_at" DESC NULLS LAST);