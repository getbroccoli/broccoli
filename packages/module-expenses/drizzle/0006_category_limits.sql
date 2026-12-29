ALTER TABLE "expense_categories" ADD COLUMN "limit_amount_minor" bigint;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD COLUMN "limit_basis" text;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD COLUMN "limit_action" text;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "vat_registered" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "receipt_required_above_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "expense_settings" ADD COLUMN "max_spend_age_days" integer DEFAULT 90 NOT NULL;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_limit_complete" CHECK (("expense_categories"."limit_amount_minor" is null) = ("expense_categories"."limit_basis" is null) and ("expense_categories"."limit_amount_minor" is null) = ("expense_categories"."limit_action" is null));--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_limit_positive" CHECK ("expense_categories"."limit_amount_minor" is null or "expense_categories"."limit_amount_minor" > 0);--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_limit_basis_known" CHECK ("expense_categories"."limit_basis" is null or "expense_categories"."limit_basis" in ('per_expense', 'per_day', 'per_month'));--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_limit_action_known" CHECK ("expense_categories"."limit_action" is null or "expense_categories"."limit_action" in ('warn', 'block'));--> statement-breakpoint
ALTER TABLE "expense_settings" ADD CONSTRAINT "expense_settings_receipt_non_negative" CHECK ("expense_settings"."receipt_required_above_minor" >= 0);--> statement-breakpoint
ALTER TABLE "expense_settings" ADD CONSTRAINT "expense_settings_age_range" CHECK ("expense_settings"."max_spend_age_days" between 0 and 3650);