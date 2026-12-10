CREATE TABLE "document_categories" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"sensitive" boolean DEFAULT false NOT NULL,
	"approval_process_key" text,
	"position" integer NOT NULL,
	CONSTRAINT "document_categories_kind_known" CHECK ("document_categories"."kind" in ('EMPLOYEE_DOCUMENTS', 'COMPANY_DOCUMENTS')),
	CONSTRAINT "document_categories_approval_known" CHECK ("document_categories"."approval_process_key" is null or "document_categories"."approval_process_key" in ('manager_approval', 'owner_approval'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "document_categories_name_unique" ON "document_categories" USING btree (lower(btrim("name")));--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"employee_id" uuid,
	"category" text NOT NULL,
	"name" text NOT NULL,
	"file_id" uuid NOT NULL,
	"size_bytes" integer NOT NULL,
	"mime_type" text NOT NULL,
	"status" text,
	"added_by_employee_id" uuid,
	"added_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "documents_file_id_unique" UNIQUE("file_id"),
	CONSTRAINT "documents_status_known" CHECK ("documents"."status" is null or "documents"."status" in ('PENDING_APPROVAL', 'APPROVED', 'REJECTED'))
);
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_category_document_categories_key_fk" FOREIGN KEY ("category") REFERENCES "public"."document_categories"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_added_by_employee_id_employees_id_fk" FOREIGN KEY ("added_by_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "documents_employee_category_idx" ON "documents" USING btree ("employee_id","category");
--> statement-breakpoint
-- The UK list Broccoli ships: nine employee categories, two company ones. A stable key stays because
-- built-in grants name it; nothing reads `sensitive` or `approval_process_key` yet.
INSERT INTO "document_categories" ("key", "name", "kind", "sensitive", "approval_process_key", "position") VALUES
	('contract', 'Contract', 'EMPLOYEE_DOCUMENTS', false, NULL, 1),
	('right_to_work', 'Right to work', 'EMPLOYEE_DOCUMENTS', true, NULL, 2),
	('identity', 'Identity', 'EMPLOYEE_DOCUMENTS', true, NULL, 3),
	('payslips', 'Payslips', 'EMPLOYEE_DOCUMENTS', false, NULL, 4),
	('fit_notes', 'Fit notes', 'EMPLOYEE_DOCUMENTS', true, NULL, 5),
	('certificates', 'Certificates and training', 'EMPLOYEE_DOCUMENTS', false, 'manager_approval', 6),
	('performance_review', 'Performance review', 'EMPLOYEE_DOCUMENTS', false, NULL, 7),
	('disciplinary', 'Disciplinary and grievance', 'EMPLOYEE_DOCUMENTS', true, NULL, 8),
	('other', 'Other', 'EMPLOYEE_DOCUMENTS', false, NULL, 9),
	('policies', 'Policies', 'COMPANY_DOCUMENTS', false, NULL, 10),
	('handbook', 'Handbook', 'COMPANY_DOCUMENTS', false, NULL, 11);
