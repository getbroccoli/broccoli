ALTER TABLE "module_builds" ADD COLUMN "release_id" uuid;--> statement-breakpoint
ALTER TABLE "module_builds" ADD COLUMN "release_requested_by" text;--> statement-breakpoint
ALTER TABLE "module_builds" ADD COLUMN "release_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "module_builds" ADD COLUMN "phase" text;--> statement-breakpoint
ALTER TABLE "module_builds" ADD COLUMN "failure" text;--> statement-breakpoint
ALTER TABLE "module_builds" ADD COLUMN "failed_migration" jsonb;--> statement-breakpoint
ALTER TABLE "module_builds" ADD COLUMN "activation_order" bigint;--> statement-breakpoint
ALTER TABLE "module_builds" ADD COLUMN "released_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "module_builds_one_release_in_progress" ON "module_builds" USING btree ((true)) WHERE "module_builds"."phase" in ('RELEASE_REQUESTED', 'RELEASE_ACTIVATED');--> statement-breakpoint
ALTER TABLE "module_builds" ADD CONSTRAINT "module_builds_release_id_unique" UNIQUE("release_id");--> statement-breakpoint
ALTER TABLE "module_builds" ADD CONSTRAINT "module_builds_activation_order_unique" UNIQUE("activation_order");