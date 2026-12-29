ALTER TABLE "inventory_assets" DROP CONSTRAINT "inventory_assets_status_check";--> statement-breakpoint
ALTER TABLE "inventory_assets" ADD COLUMN "reserved_for_id" uuid;--> statement-breakpoint
ALTER TABLE "inventory_assets" ADD COLUMN "reserved_from" date;--> statement-breakpoint
ALTER TABLE "inventory_assets" ADD CONSTRAINT "inventory_assets_status_check" CHECK ("inventory_assets"."status" in ('IN_STOCK', 'RESERVED', 'ASSIGNED', 'IN_REPAIR', 'LOST', 'RETIRED'));--> statement-breakpoint
ALTER TABLE "inventory_assets" ADD CONSTRAINT "inventory_assets_reserved_for_id_employees_id_fk" FOREIGN KEY ("reserved_for_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;
