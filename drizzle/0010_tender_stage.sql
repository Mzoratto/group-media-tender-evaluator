-- "recommended"/"approved" are no longer stored: the status is derived from the memo's approval.
UPDATE "tenders" SET "status" = 'evaluation' WHERE "status" IN ('recommended', 'approved');--> statement-breakpoint
ALTER TABLE "tenders" DROP CONSTRAINT "tenders_status_check";--> statement-breakpoint
ALTER TABLE "tenders" ADD CONSTRAINT "tenders_status_check" CHECK ("tenders"."status" in ('draft', 'open', 'evaluation'));