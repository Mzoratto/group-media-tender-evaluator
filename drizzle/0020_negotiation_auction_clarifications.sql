CREATE TABLE "clarification_recipients" (
	"clarification_id" uuid NOT NULL,
	"offer_id" uuid NOT NULL,
	"sent_on" date NOT NULL,
	CONSTRAINT "clarification_recipients_clarification_id_offer_id_pk" PRIMARY KEY("clarification_id","offer_id")
);
--> statement-breakpoint
CREATE TABLE "clarifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tender_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"offer_id" uuid,
	"topic" text NOT NULL,
	"question" text NOT NULL,
	"asked_on" date NOT NULL,
	"field_key" text,
	"country_code" text,
	"answer" text,
	"answered_by" uuid,
	"answered_on" date,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clarifications_kind_check" CHECK ("clarifications"."kind" in ('bidder_question', 'request_to_bidder')),
	CONSTRAINT "clarifications_topic_check" CHECK ("clarifications"."topic" in ('commercial', 'technical', 'legal')),
	CONSTRAINT "clarifications_request_offer_check" CHECK ("clarifications"."kind" <> 'request_to_bidder' or "clarifications"."offer_id" is not null),
	CONSTRAINT "clarifications_field_check" CHECK ("clarifications"."field_key" is null or "clarifications"."kind" = 'request_to_bidder'),
	CONSTRAINT "clarifications_question_check" CHECK (length(trim("clarifications"."question")) > 0),
	CONSTRAINT "clarifications_answer_check" CHECK (("clarifications"."answer" is null and "clarifications"."answered_by" is null and "clarifications"."answered_on" is null) or (length(trim("clarifications"."answer")) > 0 and "clarifications"."answered_by" is not null and "clarifications"."answered_on" is not null))
);
--> statement-breakpoint
CREATE TABLE "negotiation_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"round_id" uuid,
	"clarification_id" uuid,
	"offer_field_id" uuid NOT NULL,
	"old_value" jsonb,
	"new_value" jsonb NOT NULL,
	"source_kind" text NOT NULL,
	"source_label" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"logged_by" uuid NOT NULL,
	"logged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	CONSTRAINT "negotiation_revisions_origin_check" CHECK (("negotiation_revisions"."round_id" is null) <> ("negotiation_revisions"."clarification_id" is null)),
	CONSTRAINT "negotiation_revisions_source_kind_check" CHECK ("negotiation_revisions"."source_kind" in ('document', 'note')),
	CONSTRAINT "negotiation_revisions_source_label_check" CHECK (length(trim("negotiation_revisions"."source_label")) > 0),
	CONSTRAINT "negotiation_revisions_status_check" CHECK ("negotiation_revisions"."status" in ('pending', 'confirmed', 'rejected')),
	CONSTRAINT "negotiation_revisions_decision_check" CHECK (("negotiation_revisions"."status" = 'pending' and "negotiation_revisions"."decided_by" is null and "negotiation_revisions"."decided_at" is null) or ("negotiation_revisions"."status" <> 'pending' and "negotiation_revisions"."decided_by" is not null and "negotiation_revisions"."decided_at" is not null)),
	CONSTRAINT "negotiation_revisions_reject_note_check" CHECK ("negotiation_revisions"."status" <> 'rejected' or length(trim(coalesce("negotiation_revisions"."decision_note", ''))) > 0)
);
--> statement-breakpoint
CREATE TABLE "negotiation_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tender_id" uuid NOT NULL,
	"offer_id" uuid NOT NULL,
	"round_no" integer NOT NULL,
	"requested_on" date NOT NULL,
	"request_text" text NOT NULL,
	"logged_by" uuid NOT NULL,
	"reply_received_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "negotiation_rounds_offer_round_unique" UNIQUE("offer_id","round_no"),
	CONSTRAINT "negotiation_rounds_round_no_check" CHECK ("negotiation_rounds"."round_no" >= 1),
	CONSTRAINT "negotiation_rounds_request_check" CHECK (length(trim("negotiation_rounds"."request_text")) > 0),
	CONSTRAINT "negotiation_rounds_reply_check" CHECK ("negotiation_rounds"."reply_received_on" is null or "negotiation_rounds"."reply_received_on" >= "negotiation_rounds"."requested_on")
);
--> statement-breakpoint
CREATE TABLE "auction_bids" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auction_id" uuid NOT NULL,
	"participant_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"amount" numeric(18, 2) NOT NULL,
	"note" text,
	CONSTRAINT "auction_bids_participant_round_unique" UNIQUE("participant_id","round"),
	CONSTRAINT "auction_bids_round_check" CHECK ("auction_bids"."round" >= 1),
	CONSTRAINT "auction_bids_amount_check" CHECK ("auction_bids"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "auction_participants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auction_id" uuid NOT NULL,
	"agency_id" uuid NOT NULL,
	CONSTRAINT "auction_participants_unique" UNIQUE("auction_id","agency_id")
);
--> statement-breakpoint
CREATE TABLE "auctions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tender_id" uuid NOT NULL,
	"lot" text NOT NULL,
	"currency" text NOT NULL,
	"held_on" date NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid NOT NULL,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auctions_tender_id_unique" UNIQUE("tender_id"),
	CONSTRAINT "auctions_currency_check" CHECK ("auctions"."currency" in ('CZK', 'PLN', 'RON', 'EUR')),
	CONSTRAINT "auctions_status_check" CHECK ("auctions"."status" in ('draft', 'closed')),
	CONSTRAINT "auctions_lot_check" CHECK (length(trim("auctions"."lot")) > 0),
	CONSTRAINT "auctions_closed_check" CHECK (("auctions"."status" = 'closed') = ("auctions"."closed_by" is not null and "auctions"."closed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "clarification_recipients" ADD CONSTRAINT "clarification_recipients_clarification_id_clarifications_id_fk" FOREIGN KEY ("clarification_id") REFERENCES "public"."clarifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarification_recipients" ADD CONSTRAINT "clarification_recipients_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarifications" ADD CONSTRAINT "clarifications_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarifications" ADD CONSTRAINT "clarifications_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarifications" ADD CONSTRAINT "clarifications_answered_by_users_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clarifications" ADD CONSTRAINT "clarifications_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_revisions" ADD CONSTRAINT "negotiation_revisions_round_id_negotiation_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."negotiation_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_revisions" ADD CONSTRAINT "negotiation_revisions_clarification_id_clarifications_id_fk" FOREIGN KEY ("clarification_id") REFERENCES "public"."clarifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_revisions" ADD CONSTRAINT "negotiation_revisions_offer_field_id_offer_fields_id_fk" FOREIGN KEY ("offer_field_id") REFERENCES "public"."offer_fields"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_revisions" ADD CONSTRAINT "negotiation_revisions_logged_by_users_id_fk" FOREIGN KEY ("logged_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_revisions" ADD CONSTRAINT "negotiation_revisions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_rounds" ADD CONSTRAINT "negotiation_rounds_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_rounds" ADD CONSTRAINT "negotiation_rounds_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_rounds" ADD CONSTRAINT "negotiation_rounds_logged_by_users_id_fk" FOREIGN KEY ("logged_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_bids" ADD CONSTRAINT "auction_bids_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_bids" ADD CONSTRAINT "auction_bids_participant_id_auction_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."auction_participants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_participants" ADD CONSTRAINT "auction_participants_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_participants" ADD CONSTRAINT "auction_participants_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_tender_id_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."tenders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clarifications_tender_idx" ON "clarifications" USING btree ("tender_id");--> statement-breakpoint
CREATE UNIQUE INDEX "negotiation_revisions_one_pending_idx" ON "negotiation_revisions" USING btree ("offer_field_id") WHERE "negotiation_revisions"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "negotiation_revisions_round_idx" ON "negotiation_revisions" USING btree ("round_id");--> statement-breakpoint
CREATE INDEX "negotiation_rounds_tender_idx" ON "negotiation_rounds" USING btree ("tender_id");