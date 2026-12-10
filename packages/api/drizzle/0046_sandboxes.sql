CREATE TABLE "sandboxes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_by" text NOT NULL,
	"slot" text NOT NULL,
	"build" jsonb NOT NULL,
	"build_digest" text NOT NULL,
	"ready_digest" text,
	"starting_data" text NOT NULL,
	"secrets" text NOT NULL,
	"prepared_at" timestamp with time zone,
	"last_used_at" timestamp with time zone NOT NULL,
	CONSTRAINT "sandboxes_slot_known" CHECK ("sandboxes"."slot" in ('AGENT')),
	CONSTRAINT "sandboxes_starting_data_known" CHECK ("sandboxes"."starting_data" in ('DEMO_DATA', 'LIVE_SETTINGS_WITH_DEMO_PEOPLE', 'MASKED_SNAPSHOT', 'FULL_SNAPSHOT'))
);
--> statement-breakpoint
CREATE TABLE "sandbox_settings" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"live_copy" boolean DEFAULT false NOT NULL,
	CONSTRAINT "sandbox_settings_singleton" CHECK ("sandbox_settings"."id")
);
--> statement-breakpoint
-- The single settings row, off, so a lock on it always has a row to take.
INSERT INTO "sandbox_settings" DEFAULT VALUES;--> statement-breakpoint
CREATE TABLE "sandbox_auto_publish" (
	"user_id" text PRIMARY KEY NOT NULL,
	"agent_connection_id" text NOT NULL,
	"turned_on_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sandbox_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sandbox_id" uuid NOT NULL,
	"slot" text NOT NULL,
	"started_by" text NOT NULL,
	"via_agent_connection" text,
	"build" jsonb NOT NULL,
	"build_digest" text NOT NULL,
	"state" text NOT NULL,
	"credential_hash" text,
	"migrations" jsonb,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"end_reason" text,
	CONSTRAINT "sandbox_runs_slot_known" CHECK ("sandbox_runs"."slot" in ('AGENT')),
	CONSTRAINT "sandbox_runs_state_known" CHECK ("sandbox_runs"."state" in ('PREPARING', 'RELEASING', 'READY', 'ENDED', 'FAILED')),
	CONSTRAINT "sandbox_runs_end_reason_known" CHECK ("sandbox_runs"."end_reason" in ('STOPPED_BY_PERSON', 'IDLE', 'RESET', 'SLOT_TAKEN', 'FAILED')),
	CONSTRAINT "sandbox_runs_ended_together" CHECK (num_nonnulls("sandbox_runs"."ended_at", "sandbox_runs"."end_reason") in (0, 2))
);
--> statement-breakpoint
ALTER TABLE "sandbox_runs" ADD CONSTRAINT "sandbox_runs_sandbox_fk" FOREIGN KEY ("sandbox_id") REFERENCES "public"."sandboxes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sandbox_runs_one_live_per_slot" ON "sandbox_runs" USING btree ("slot") WHERE "sandbox_runs"."ended_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "sandbox_runs_one_live_per_sandbox" ON "sandbox_runs" USING btree ("sandbox_id") WHERE "sandbox_runs"."ended_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "sandboxes_one_agent_preview_per_person" ON "sandboxes" USING btree ("created_by");