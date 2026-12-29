CREATE TABLE "broccoli_release_state" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"last_served_release" text,
	CONSTRAINT "broccoli_release_state_singleton" CHECK ("broccoli_release_state"."id")
);
--> statement-breakpoint
CREATE TABLE "broccoli_updates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"from_release" text NOT NULL,
	"to_release" text NOT NULL,
	"backup_identity" jsonb NOT NULL,
	"status" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"served_at" timestamp with time zone,
	"rolled_back_at" timestamp with time zone,
	CONSTRAINT "broccoli_updates_status" CHECK ("broccoli_updates"."status" in ('UPDATE_STARTED', 'UPDATE_SERVED', 'UPDATE_ROLLED_BACK'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "broccoli_updates_one_started" ON "broccoli_updates" USING btree ((true)) WHERE "broccoli_updates"."status" = 'UPDATE_STARTED';