CREATE TABLE "module_packages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"module" text NOT NULL,
	"version" text NOT NULL,
	"digest" text NOT NULL,
	"manifest" jsonb NOT NULL,
	"file_id" uuid NOT NULL,
	"submitted_by" text NOT NULL,
	"via_agent_connection" text NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "module_packages" ADD CONSTRAINT "module_packages_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "module_packages_digest" ON "module_packages" USING btree ("digest");