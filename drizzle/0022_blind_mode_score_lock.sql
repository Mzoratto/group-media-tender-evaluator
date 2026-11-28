ALTER TABLE "tenders" ADD COLUMN "blind_mode" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tenders" ADD COLUMN "scores_locked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tenders" ADD COLUMN "scores_locked_by" uuid;--> statement-breakpoint
ALTER TABLE "tenders" ADD CONSTRAINT "tenders_scores_locked_by_users_id_fk" FOREIGN KEY ("scores_locked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenders" ADD CONSTRAINT "tenders_scores_lock_check" CHECK (("tenders"."scores_locked_at" is null) = ("tenders"."scores_locked_by" is null));