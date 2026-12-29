ALTER TABLE "expense_settings" ADD COLUMN "pay_from_name" text;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "pay_from_sort_code" text;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "pay_from_account_number" text;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "bacs_service_user_number" text;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "mileage_ledger_code" text;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "per_diem_ledger_code" text;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "sage_50_standard_20" text;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "sage_50_reduced_5" text;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "sage_50_zero_rated" text;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "sage_50_no_vat" text;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD CONSTRAINT "expense_settings_pay_from" CHECK (num_nulls("expense_settings"."pay_from_name", "expense_settings"."pay_from_sort_code", "expense_settings"."pay_from_account_number") in (0, 3));