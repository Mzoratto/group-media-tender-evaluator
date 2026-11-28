CREATE TABLE "contracts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"supplier" text NOT NULL,
	"country_code" text NOT NULL,
	"category" text NOT NULL,
	"annual_value" numeric(18, 2) NOT NULL,
	"currency" text NOT NULL,
	"fx_rate_per_eur" numeric(18, 6) NOT NULL,
	"fx_date" date NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"notice_days" integer NOT NULL,
	"auto_renewal" boolean NOT NULL,
	"renewal_term_months" integer,
	"archived" boolean DEFAULT false NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contracts_country_check" CHECK ("contracts"."country_code" in ('CZ', 'SK', 'PL', 'RO', 'HR', 'ME', 'LT')),
	CONSTRAINT "contracts_dates_check" CHECK ("contracts"."end_date" > "contracts"."start_date"),
	CONSTRAINT "contracts_notice_days_check" CHECK ("contracts"."notice_days" between 0 and 365),
	CONSTRAINT "contracts_value_check" CHECK ("contracts"."annual_value" > 0 and "contracts"."fx_rate_per_eur" > 0),
	CONSTRAINT "contracts_renewal_check" CHECK (("contracts"."auto_renewal" and "contracts"."renewal_term_months" between 1 and 60) or (not "contracts"."auto_renewal" and "contracts"."renewal_term_months" is null))
);
--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contracts_end_date_idx" ON "contracts" USING btree ("end_date");