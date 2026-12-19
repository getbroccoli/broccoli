CREATE TABLE "expense_receipt_scans" (
	"expense_id" uuid PRIMARY KEY NOT NULL,
	"attachment_id" uuid NOT NULL,
	"status" text NOT NULL,
	CONSTRAINT "expense_receipt_scans_attachment_unique" UNIQUE("attachment_id"),
	CONSTRAINT "expense_receipt_scans_status_known" CHECK ("expense_receipt_scans"."status" in ('pending', 'read', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "expense_lines" DROP CONSTRAINT "expense_lines_one_shape";--> statement-breakpoint
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_receipt_has_merchant";--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "spend_date" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ALTER COLUMN "total_minor" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "filled_from_receipt" text[] DEFAULT ARRAY[]::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "receipt_total_minor" bigint;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "receipt_total_currency" char(3);--> statement-breakpoint
ALTER TABLE "expense_receipt_scans" ADD CONSTRAINT "expense_receipt_scans_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_one_shape" CHECK (("expense_lines"."miles" is null and "expense_lines"."rate_pence" is null) or ("expense_lines"."category_id" is null and "expense_lines"."miles" is not null and "expense_lines"."rate_pence" is not null));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_claimed_complete" CHECK ("expenses"."status" not in ('submitted', 'approved') or (
        "expenses"."spend_date" is not null and "expenses"."total_minor" is not null
        and ("expenses"."kind" = 'mileage' or "expenses"."merchant" is not null)
      ));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_filled_from_receipt" CHECK ("expenses"."filled_from_receipt" <@ ARRAY['merchant', 'spend_date', 'total', 'vat', 'category', 'currency']::text[]);--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_receipt_total_pair" CHECK (("expenses"."receipt_total_minor" is null) = ("expenses"."receipt_total_currency" is null));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_receipt_has_merchant" CHECK ("expenses"."kind" = 'receipt' or "expenses"."merchant" is null);