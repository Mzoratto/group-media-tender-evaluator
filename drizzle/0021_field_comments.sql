CREATE TABLE "field_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"offer_field_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "field_comments_text_check" CHECK (length(trim("field_comments"."text")) between 3 and 1000)
);
--> statement-breakpoint
ALTER TABLE "field_comments" ADD CONSTRAINT "field_comments_offer_field_id_offer_fields_id_fk" FOREIGN KEY ("offer_field_id") REFERENCES "public"."offer_fields"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "field_comments" ADD CONSTRAINT "field_comments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "field_comments_field_idx" ON "field_comments" USING btree ("offer_field_id");