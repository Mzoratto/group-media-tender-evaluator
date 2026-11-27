DROP INDEX "benchmark_records_lookup_idx";--> statement-breakpoint
ALTER TABLE "benchmark_records" ALTER COLUMN "country_code" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "benchmark_records" ADD CONSTRAINT "benchmark_records_source_offer_field_id_offer_fields_id_fk" FOREIGN KEY ("source_offer_field_id") REFERENCES "public"."offer_fields"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "benchmark_records_source_unique" ON "benchmark_records" USING btree ("source_offer_field_id",coalesce("role", '')) WHERE "benchmark_records"."source_offer_field_id" is not null;--> statement-breakpoint
CREATE INDEX "benchmark_records_lookup_idx" ON "benchmark_records" USING btree ("metric","country_code","channel","role","year");