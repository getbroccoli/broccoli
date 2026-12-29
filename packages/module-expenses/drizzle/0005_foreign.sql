CREATE TABLE "expense_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"foreign_rate_tolerance_percent" integer DEFAULT 5 NOT NULL,
	CONSTRAINT "expense_settings_only" CHECK ("expense_settings"."id" = 'only'),
	CONSTRAINT "expense_settings_tolerance_percent" CHECK ("expense_settings"."foreign_rate_tolerance_percent" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "expense_lines" ADD COLUMN "original_minor" bigint;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD COLUMN "original_currency" char(3);--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "foreign_currency" char(3);--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "foreign_total_minor" bigint;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "foreign_rate" numeric(20, 10);--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "foreign_source" text;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "foreign_rate_date" date;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "foreign_flag" text;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_original_pair" CHECK (("expense_lines"."original_minor" is null) = ("expense_lines"."original_currency" is null));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_foreign_complete" CHECK ((
        "expenses"."foreign_currency" is null and "expenses"."foreign_total_minor" is null
        and "expenses"."foreign_rate" is null and "expenses"."foreign_source" is null
        and "expenses"."foreign_rate_date" is null
      ) or (
        "expenses"."foreign_currency" is not null and "expenses"."foreign_total_minor" is not null
        and "expenses"."foreign_rate" is not null and "expenses"."foreign_source" is not null
        and "expenses"."foreign_rate_date" is not null
      ));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_foreign_flag" CHECK ("expenses"."foreign_flag" is null or "expenses"."foreign_flag" = 'differs_from_reference');--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_foreign_source" CHECK ("expenses"."foreign_source" is null or "expenses"."foreign_source" in ('ecb_daily', 'entered_rate', 'card_statement'));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_foreign_rate_positive" CHECK ("expenses"."foreign_rate" is null or "expenses"."foreign_rate" > 0);--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_foreign_currency_differs" CHECK ("expenses"."foreign_currency" is null or "expenses"."foreign_currency" <> "expenses"."total_currency");--> statement-breakpoint
INSERT INTO "expense_settings" ("id", "foreign_rate_tolerance_percent") VALUES ('only', 5);
