ALTER TABLE "inventory_holdings" ADD COLUMN "outcome" text;--> statement-breakpoint
ALTER TABLE "inventory_holdings" ADD COLUMN "location_id" uuid;--> statement-breakpoint
ALTER TABLE "inventory_holdings" ADD COLUMN "handed_out_by_id" uuid;--> statement-breakpoint
ALTER TABLE "inventory_holdings" ADD COLUMN "taken_back_by_id" uuid;--> statement-breakpoint
-- Rows written by hand before hand out existed: an assigned asset sat nowhere, and a closed holding came back.
UPDATE "inventory_assets" SET "location_id" = NULL WHERE "status" = 'ASSIGNED';--> statement-breakpoint
UPDATE "inventory_holdings" SET "outcome" = 'RETURNED' WHERE "until" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_holdings_one_open_idx" ON "inventory_holdings" USING btree ("asset_id") WHERE "inventory_holdings"."until" is null;--> statement-breakpoint
ALTER TABLE "inventory_assets" ADD CONSTRAINT "inventory_assets_assigned_nowhere_check" CHECK ("inventory_assets"."status" <> 'ASSIGNED' or "inventory_assets"."location_id" is null);--> statement-breakpoint
ALTER TABLE "inventory_holdings" ADD CONSTRAINT "inventory_holdings_outcome_check" CHECK ("inventory_holdings"."outcome" in ('RETURNED', 'LOST'));--> statement-breakpoint
ALTER TABLE "inventory_holdings" ADD CONSTRAINT "inventory_holdings_until_check" CHECK ("inventory_holdings"."until" is null or "inventory_holdings"."until" >= "inventory_holdings"."from");--> statement-breakpoint
ALTER TABLE "inventory_holdings" ADD CONSTRAINT "inventory_holdings_closed_check" CHECK (("inventory_holdings"."until" is null) = ("inventory_holdings"."outcome" is null));--> statement-breakpoint
ALTER TABLE "inventory_holdings" ADD CONSTRAINT "inventory_holdings_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_holdings" ADD CONSTRAINT "inventory_holdings_handed_out_by_id_employees_id_fk" FOREIGN KEY ("handed_out_by_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_holdings" ADD CONSTRAINT "inventory_holdings_taken_back_by_id_employees_id_fk" FOREIGN KEY ("taken_back_by_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;
