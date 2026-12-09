CREATE TABLE "example_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"reference" text NOT NULL,
	"asset_id" uuid,
	"assignee_id" uuid,
	"coordinator_id" uuid,
	"date" date,
	"status" text NOT NULL,
	"notes" text,
	"points" integer,
	"member_ids" uuid[] DEFAULT '{}' NOT NULL,
	CONSTRAINT "example_items_status_check" CHECK ("example_items"."status" in ('planned', 'active', 'done'))
);
--> statement-breakpoint
CREATE TABLE "example_assets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "example_items" ADD CONSTRAINT "example_items_asset_id_example_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."example_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "example_items_reference_idx" ON "example_items" USING btree ("reference","id");--> statement-breakpoint
CREATE INDEX "example_items_assignee_idx" ON "example_items" USING btree ("assignee_id");--> statement-breakpoint
CREATE INDEX "example_items_coordinator_idx" ON "example_items" USING btree ("coordinator_id");--> statement-breakpoint
CREATE INDEX "example_items_date_idx" ON "example_items" USING btree ("date");--> statement-breakpoint
CREATE INDEX "example_items_asset_idx" ON "example_items" USING btree ("asset_id");--> statement-breakpoint
CREATE UNIQUE INDEX "example_assets_name_idx" ON "example_assets" USING btree ("name");--> statement-breakpoint
ALTER TABLE "example_items" ADD CONSTRAINT "example_items_assignee_id_employees_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "example_items" ADD CONSTRAINT "example_items_coordinator_id_employees_id_fk" FOREIGN KEY ("coordinator_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;
