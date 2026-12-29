CREATE TABLE "expense_mileage_rates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"vehicle" text NOT NULL,
	"effective_from" date NOT NULL,
	"hmrc_first" integer NOT NULL,
	"hmrc_above" integer NOT NULL,
	"company_first" integer NOT NULL,
	"company_above" integer NOT NULL,
	CONSTRAINT "expense_mileage_rates_vehicle_from" UNIQUE("vehicle","effective_from"),
	CONSTRAINT "expense_mileage_rates_vehicle_known" CHECK ("expense_mileage_rates"."vehicle" in ('car_or_van', 'motorcycle', 'bicycle', 'passenger')),
	CONSTRAINT "expense_mileage_rates_hmrc_first" CHECK ("expense_mileage_rates"."hmrc_first" between 0 and 999),
	CONSTRAINT "expense_mileage_rates_hmrc_above" CHECK ("expense_mileage_rates"."hmrc_above" between 0 and 999),
	CONSTRAINT "expense_mileage_rates_company_first" CHECK ("expense_mileage_rates"."company_first" between 0 and 999),
	CONSTRAINT "expense_mileage_rates_company_above" CHECK ("expense_mileage_rates"."company_above" between 0 and 999)
);
--> statement-breakpoint
CREATE TABLE "expense_mileage" (
	"expense_id" uuid PRIMARY KEY NOT NULL,
	"origin" text NOT NULL,
	"destination" text NOT NULL,
	"return_journey" boolean NOT NULL,
	"miles" numeric(7, 1) NOT NULL,
	"vehicle" text NOT NULL,
	"passengers" integer NOT NULL,
	"purpose" text,
	CONSTRAINT "expense_mileage_vehicle_known" CHECK ("expense_mileage"."vehicle" in ('car_or_van', 'motorcycle', 'bicycle')),
	CONSTRAINT "expense_mileage_miles_range" CHECK ("expense_mileage"."miles" > 0 and "expense_mileage"."miles" <= 99999.9),
	CONSTRAINT "expense_mileage_passengers_range" CHECK ("expense_mileage"."passengers" between 0 and 8),
	CONSTRAINT "expense_mileage_passengers_on_car" CHECK ("expense_mileage"."vehicle" = 'car_or_van' or "expense_mileage"."passengers" = 0)
);
--> statement-breakpoint
ALTER TABLE "expense_lines" ALTER COLUMN "category_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "merchant" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD COLUMN "miles" numeric(7, 1);--> statement-breakpoint
ALTER TABLE "expense_lines" ADD COLUMN "rate_pence" integer;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD COLUMN "taxable_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "kind" text DEFAULT 'receipt' NOT NULL;--> statement-breakpoint
ALTER TABLE "expense_mileage" ADD CONSTRAINT "expense_mileage_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_one_shape" CHECK (("expense_lines"."category_id" is not null and "expense_lines"."miles" is null and "expense_lines"."rate_pence" is null) or ("expense_lines"."category_id" is null and "expense_lines"."miles" is not null and "expense_lines"."rate_pence" is not null));--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_mileage_vat" CHECK ("expense_lines"."miles" is null or ("expense_lines"."vat_rate" = 'no_vat' and "expense_lines"."vat_minor" = 0));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_kind_known" CHECK ("expenses"."kind" in ('receipt', 'mileage'));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_receipt_has_merchant" CHECK (("expenses"."kind" = 'receipt') = ("expenses"."merchant" is not null));--> statement-breakpoint
-- HMRC approved mileage rates. Company pence start equal to HMRC; settings change only those.
-- Cars and vans rise on 6 April 2026. The announced 2027 rate is not seeded.
INSERT INTO "expense_mileage_rates" ("vehicle", "effective_from", "hmrc_first", "hmrc_above", "company_first", "company_above") VALUES
	('car_or_van', '1900-01-01', 45, 25, 45, 25),
	('motorcycle', '1900-01-01', 24, 24, 24, 24),
	('bicycle', '1900-01-01', 20, 20, 20, 20),
	('passenger', '1900-01-01', 5, 5, 5, 5),
	('car_or_van', '2026-04-06', 55, 25, 55, 25);
