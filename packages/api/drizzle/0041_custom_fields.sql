CREATE TABLE "custom_field_definitions" (
	"field_id" text PRIMARY KEY NOT NULL,
	"module_id" text NOT NULL,
	"record_type" text NOT NULL,
	"definition" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "fields" jsonb DEFAULT '{}'::jsonb NOT NULL;