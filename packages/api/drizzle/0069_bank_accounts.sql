CREATE TABLE "bank_accounts" (
	"employee_id" uuid PRIMARY KEY NOT NULL,
	"account_name" text NOT NULL,
	"sort_code" text NOT NULL,
	"account_number" text NOT NULL,
	"roll_number" text,
	"changed_at" timestamp with time zone NOT NULL,
	"changed_by_employee_id" uuid,
	CONSTRAINT "bank_accounts_sort_code_six_digits" CHECK ("bank_accounts"."sort_code" ~ '^[0-9]{6}$'),
	CONSTRAINT "bank_accounts_account_number_eight_digits" CHECK ("bank_accounts"."account_number" ~ '^[0-9]{8}$'),
	CONSTRAINT "bank_accounts_account_name_length" CHECK (char_length("bank_accounts"."account_name") between 1 and 140),
	CONSTRAINT "bank_accounts_roll_number_length" CHECK ("bank_accounts"."roll_number" is null or char_length("bank_accounts"."roll_number") between 1 and 18)
);
--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_changed_by_employee_id_employees_id_fk" FOREIGN KEY ("changed_by_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_accounts_changed_by_employee_id_idx" ON "bank_accounts" USING btree ("changed_by_employee_id");