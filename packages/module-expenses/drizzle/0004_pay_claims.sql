ALTER TABLE "expense_claims" DROP CONSTRAINT "expense_claims_status_known";--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "paid_on" date;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "payment_method" text;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "payment_reference" text;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "paid_to" text;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "payment_batch_id" uuid;--> statement-breakpoint
CREATE INDEX "expense_claims_batch_idx" ON "expense_claims" USING btree ("payment_batch_id");--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_payment" CHECK (("expense_claims"."status" = 'paid') = ("expense_claims"."paid_on" is not null and "expense_claims"."payment_method" is not null) and ("expense_claims"."status" = 'paid' or ("expense_claims"."payment_reference" is null and "expense_claims"."paid_to" is null and "expense_claims"."payment_batch_id" is null)) and ("expense_claims"."payment_method" is distinct from 'bank_transfer' or "expense_claims"."paid_to" is not null));--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_status_known" CHECK ("expense_claims"."status" in ('submitted', 'withdrawn', 'to_pay', 'closed', 'paid'));