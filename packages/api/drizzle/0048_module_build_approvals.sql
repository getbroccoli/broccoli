CREATE TABLE "module_builds" (
	"id" uuid PRIMARY KEY NOT NULL,
	"build" jsonb NOT NULL,
	"build_digest" text NOT NULL,
	"tested_in_run" uuid NOT NULL,
	"sandbox_name" text NOT NULL,
	"starting_data" text NOT NULL,
	"started_by_agent" boolean NOT NULL,
	"approved_by" text NOT NULL,
	"approved_at" timestamp with time zone NOT NULL,
	"base_released_build_id" uuid,
	"base_build_digest" text NOT NULL,
	CONSTRAINT "module_builds_tested_in_run_unique" UNIQUE("tested_in_run")
);
--> statement-breakpoint
ALTER TABLE "sandbox_runs" ADD COLUMN "base_released_build_id" uuid;--> statement-breakpoint
ALTER TABLE "sandbox_runs" ADD COLUMN "base_build_digest" text;--> statement-breakpoint
ALTER TABLE "sandbox_runs" ADD COLUMN "attested_release_identity" text;--> statement-breakpoint
ALTER TABLE "sandbox_runs" ADD COLUMN "migration_witness" jsonb;--> statement-breakpoint
CREATE INDEX "module_builds_approved_order" ON "module_builds" USING btree ("approved_at","id");