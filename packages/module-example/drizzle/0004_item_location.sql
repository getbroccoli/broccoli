ALTER TABLE "example_items" ADD COLUMN "location_id" uuid;--> statement-breakpoint
ALTER TABLE "example_items" ADD CONSTRAINT "example_items_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "example_items_location_idx" ON "example_items" USING btree ("location_id");