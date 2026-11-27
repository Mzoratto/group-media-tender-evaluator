CREATE TABLE "criteria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tender_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"kind" text NOT NULL,
	"method" text NOT NULL,
	"weight" integer NOT NULL,
	"sort" integer NOT NULL,
	CONSTRAINT "criteria_kind_check" CHECK ("criteria"."kind" in ('commercial', 'quality')),
	CONSTRAINT "criteria_method_check" CHECK ("criteria"."method" in ('price_formula', 'hand_scored')),
	CONSTRAINT "criteria_weight_check" CHECK ("criteria"."weight" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "score_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tender_id" uuid NOT NULL,
	"offer_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"suggested_score" integer NOT NULL,
	"reasoning" text NOT NULL,
	"source_label" text NOT NULL,
	"model" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"final_score" integer,
	"final_comment" text,
	CONSTRAINT "score_suggestions_status_check" CHECK ("score_suggestions"."status" in ('pending', 'accepted', 'changed')),
	CONSTRAINT "score_suggestions_suggested_check" CHECK ("score_suggestions"."suggested_score" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tender_id" uuid NOT NULL,
	"offer_id" uuid NOT NULL,
	"criterion_id" uuid NOT NULL,
	"scorer_id" uuid NOT NULL,
	"score" integer NOT NULL,
	"comment" text NOT NULL,
	"suggestion_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scores_offer_criterion_scorer_unique" UNIQUE("offer_id","criterion_id","scorer_id"),
	CONSTRAINT "scores_score_check" CHECK ("scores"."score" between 1 and 5),
	CONSTRAINT "scores_comment_check" CHECK (length("scores"."comment") between 10 and 1000)
);
--> statement-breakpoint
ALTER TABLE "criteria" ADD CONSTRAINT "criteria_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_suggestions" ADD CONSTRAINT "score_suggestions_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_suggestions" ADD CONSTRAINT "score_suggestions_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_suggestions" ADD CONSTRAINT "score_suggestions_criterion_id_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."criteria"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_suggestions" ADD CONSTRAINT "score_suggestions_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scores" ADD CONSTRAINT "scores_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scores" ADD CONSTRAINT "scores_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scores" ADD CONSTRAINT "scores_criterion_id_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."criteria"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scores" ADD CONSTRAINT "scores_scorer_id_users_id_fk" FOREIGN KEY ("scorer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;