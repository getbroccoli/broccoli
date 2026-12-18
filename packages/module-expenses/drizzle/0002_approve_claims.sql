ALTER TABLE "expense_claims" DROP CONSTRAINT "expense_claims_status_known";--> statement-breakpoint
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_status_known";--> statement-breakpoint
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_claim_with_status";--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "submitted_total_minor" bigint;--> statement-breakpoint
UPDATE "expense_claims" SET "submitted_total_minor" = "total_minor";--> statement-breakpoint
ALTER TABLE "expense_claims" ALTER COLUMN "submitted_total_minor" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "decided_by_employee_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "decision_comment" text;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "rejected_from_claim_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_rejected_from_claim_id_expense_claims_id_fk" FOREIGN KEY ("rejected_from_claim_id") REFERENCES "public"."expense_claims"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expenses_rejected_from_claim_idx" ON "expenses" USING btree ("rejected_from_claim_id");--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_status_known" CHECK ("expense_claims"."status" in ('submitted', 'withdrawn', 'to_pay', 'closed'));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_rejected_from_claim" CHECK (("expenses"."status" = 'rejected') = ("expenses"."rejected_from_claim_id" is not null));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_status_known" CHECK ("expenses"."status" in ('not_claimed', 'submitted', 'approved', 'rejected'));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_claim_with_status" CHECK (("expenses"."status" in ('submitted', 'approved')) = ("expenses"."claim_id" is not null));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_decided_by_employee_id_employees_id_fk" FOREIGN KEY ("decided_by_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;
