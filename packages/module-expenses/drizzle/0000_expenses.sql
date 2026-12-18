CREATE TABLE "expense_categories" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"ledger_code" text,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expense_claims" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"employee_id" uuid NOT NULL,
	"title" text,
	"status" text NOT NULL,
	"total_minor" bigint NOT NULL,
	"total_currency" text NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_claims_status_known" CHECK ("expense_claims"."status" in ('submitted', 'withdrawn'))
);
--> statement-breakpoint
CREATE TABLE "expense_lines" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"expense_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"category_id" uuid NOT NULL,
	"description" text,
	"amount_minor" bigint NOT NULL,
	"vat_rate" text NOT NULL,
	"vat_minor" bigint NOT NULL,
	CONSTRAINT "expense_lines_position_unique" UNIQUE("expense_id","position"),
	CONSTRAINT "expense_lines_vat_rate_known" CHECK ("expense_lines"."vat_rate" in ('standard_20', 'reduced_5', 'zero_rated', 'no_vat')),
	CONSTRAINT "expense_lines_amount_positive" CHECK ("expense_lines"."amount_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"employee_id" uuid NOT NULL,
	"claim_id" uuid,
	"status" text NOT NULL,
	"spend_date" date NOT NULL,
	"merchant" text NOT NULL,
	"description" text,
	"total_minor" bigint NOT NULL,
	"total_currency" text NOT NULL,
	"shared" text DEFAULT 'false' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expenses_status_known" CHECK ("expenses"."status" in ('not_claimed', 'submitted')),
	CONSTRAINT "expenses_shared_known" CHECK ("expenses"."shared" in ('false', 'true')),
	CONSTRAINT "expenses_claim_with_status" CHECK (("expenses"."status" = 'submitted') = ("expenses"."claim_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_category_id_expense_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."expense_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_claim_id_expense_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."expense_claims"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "expense_categories_name_unique" ON "expense_categories" USING btree (lower(btrim("name")));--> statement-breakpoint
CREATE INDEX "expense_claims_employee_idx" ON "expense_claims" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "expense_lines_category_idx" ON "expense_lines" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "expenses_employee_idx" ON "expenses" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "expenses_claim_idx" ON "expenses" USING btree ("claim_id");--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;
