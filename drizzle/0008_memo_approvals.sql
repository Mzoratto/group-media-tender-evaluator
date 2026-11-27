CREATE TABLE "memo_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tender_id" uuid NOT NULL,
	"option_id" text NOT NULL,
	"option_label" text NOT NULL,
	"approved_by" uuid NOT NULL,
	"approved_by_name" text NOT NULL,
	"approved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"comment" text NOT NULL,
	"memo_hash" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	CONSTRAINT "memo_approvals_comment_check" CHECK (length("memo_approvals"."comment") between 10 and 1000)
);
--> statement-breakpoint
ALTER TABLE "memo_approvals" ADD CONSTRAINT "memo_approvals_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memo_approvals" ADD CONSTRAINT "memo_approvals_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "memo_approvals_tender_idx" ON "memo_approvals" USING btree ("tender_id","approved_at" DESC NULLS LAST);