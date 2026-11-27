ALTER TABLE "tenders" ADD COLUMN "reference" text;--> statement-breakpoint
UPDATE "tenders" SET "reference" = numbered."reference"
FROM (
  SELECT "id", 'DEMO-' || to_char("created_at", 'YYYY') || '-' || lpad((row_number() OVER (PARTITION BY to_char("created_at", 'YYYY') ORDER BY "created_at", "id"))::text, 2, '0') AS "reference"
  FROM "tenders"
) AS numbered
WHERE "tenders"."id" = numbered."id";--> statement-breakpoint
ALTER TABLE "tenders" ALTER COLUMN "reference" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "criteria" ADD COLUMN "fixed_on" date;--> statement-breakpoint
UPDATE "criteria" SET "fixed_on" = "tenders"."created_at"::date FROM "tenders" WHERE "tenders"."id" = "criteria"."tender_id";--> statement-breakpoint
ALTER TABLE "criteria" ALTER COLUMN "fixed_on" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tenders" ADD CONSTRAINT "tenders_reference_unique" UNIQUE("reference");--> statement-breakpoint
ALTER TABLE "tenders" ADD CONSTRAINT "tenders_reference_check" CHECK ("tenders"."reference" ~ '^DEMO-[0-9]{4}-[0-9]{2}$');
