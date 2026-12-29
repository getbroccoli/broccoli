ALTER TABLE "working_pattern_versions" DROP CONSTRAINT "working_pattern_versions_bank_holiday_calendar_known";--> statement-breakpoint
UPDATE "working_pattern_versions" SET "bank_holiday_calendar" = CASE "bank_holiday_calendar"
  WHEN 'england_and_wales' THEN 'GB-ENG'
  WHEN 'scotland' THEN 'GB-SCT'
  WHEN 'northern_ireland' THEN 'GB-NIR'
END;--> statement-breakpoint
ALTER TABLE "working_pattern_versions" ALTER COLUMN "bank_holiday_calendar" SET DEFAULT 'GB-ENG';--> statement-breakpoint
ALTER TABLE "working_pattern_versions" ADD CONSTRAINT "working_pattern_versions_bank_holiday_calendar_code" CHECK ("working_pattern_versions"."bank_holiday_calendar" ~ '^[A-Z]{2}(-[A-Z0-9]+)*$');