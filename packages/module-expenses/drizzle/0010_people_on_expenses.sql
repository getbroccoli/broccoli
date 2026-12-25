ALTER TABLE "expense_categories" DROP CONSTRAINT "expense_categories_limit_basis_known";--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "people" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_limit_basis_known" CHECK ("expense_categories"."limit_basis" is null or "expense_categories"."limit_basis" in ('per_expense', 'per_person', 'per_day', 'per_month'));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_people_range" CHECK ("expenses"."people" between 1 and 1000);