ALTER TABLE "benchmark_records" DROP CONSTRAINT "benchmark_records_metric_check";--> statement-breakpoint
ALTER TABLE "benchmark_records" ADD COLUMN "amount" numeric(18, 4);--> statement-breakpoint
ALTER TABLE "benchmark_records" ADD COLUMN "headline_pct" numeric(9, 4);--> statement-breakpoint
ALTER TABLE "benchmark_records" ADD COLUMN "rate_basis" text;--> statement-breakpoint
-- Fees are now benchmarked as a share of media cost; absolute fee records cannot be converted without it.
-- The seed and the review feed write them again as fee_pct.
DELETE FROM "benchmark_records" WHERE "metric" = 'fee_annual';--> statement-breakpoint
-- Commission records so far held the first-tier rate: keep them, labelled as headline rates.
UPDATE "benchmark_records" SET "headline_pct" = "value", "rate_basis" = 'headline' WHERE "metric" = 'commission_pct';--> statement-breakpoint
ALTER TABLE "benchmark_records" ADD CONSTRAINT "benchmark_records_rate_basis_check" CHECK ("benchmark_records"."rate_basis" in ('effective', 'headline'));--> statement-breakpoint
ALTER TABLE "benchmark_records" ADD CONSTRAINT "benchmark_records_metric_check" CHECK ("benchmark_records"."metric" in ('cpm', 'commission_pct', 'fee_pct', 'day_rate'));