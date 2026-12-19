CREATE TABLE "inventory_assets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"title" text NOT NULL,
	"tag" text NOT NULL,
	"model_id" uuid NOT NULL,
	"serial_number" text,
	"status" text DEFAULT 'IN_STOCK' NOT NULL,
	"condition" text DEFAULT 'GOOD' NOT NULL,
	"holder_id" uuid,
	"holder_since" date,
	"return_by" date,
	"location_id" uuid,
	"purchase_date" date,
	"purchase_price_minor" bigint,
	"purchase_price_currency" char(3),
	"warranty_until" date,
	"notes" text,
	"fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_assets_status_check" CHECK ("inventory_assets"."status" in ('IN_STOCK', 'ASSIGNED', 'IN_REPAIR', 'LOST', 'RETIRED')),
	CONSTRAINT "inventory_assets_condition_check" CHECK ("inventory_assets"."condition" in ('NEW', 'GOOD', 'WORN', 'DAMAGED')),
	CONSTRAINT "inventory_assets_purchase_price_pair_check" CHECK (("inventory_assets"."purchase_price_minor" is null) = ("inventory_assets"."purchase_price_currency" is null))
);
--> statement-breakpoint
CREATE TABLE "inventory_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_holdings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"asset_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"title" text NOT NULL,
	"from" date NOT NULL,
	"until" date,
	"return_by" date,
	"condition_out" text NOT NULL,
	"condition_in" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_models" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"manufacturer" text,
	"category_id" uuid NOT NULL,
	"support_contact" text,
	"support_instructions" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_tag_counter" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"last" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "inventory_tag_counter_one_row" CHECK ("inventory_tag_counter"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "inventory_assets" ADD CONSTRAINT "inventory_assets_model_id_inventory_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."inventory_models"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_holdings" ADD CONSTRAINT "inventory_holdings_asset_id_inventory_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."inventory_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_models" ADD CONSTRAINT "inventory_models_category_id_inventory_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."inventory_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_assets_tag_idx" ON "inventory_assets" USING btree ("tag");--> statement-breakpoint
CREATE INDEX "inventory_assets_title_idx" ON "inventory_assets" USING btree ("title","id");--> statement-breakpoint
CREATE INDEX "inventory_assets_model_idx" ON "inventory_assets" USING btree ("model_id");--> statement-breakpoint
CREATE INDEX "inventory_assets_holder_idx" ON "inventory_assets" USING btree ("holder_id");--> statement-breakpoint
CREATE INDEX "inventory_assets_location_idx" ON "inventory_assets" USING btree ("location_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_categories_name_idx" ON "inventory_categories" USING btree ("name");--> statement-breakpoint
CREATE INDEX "inventory_holdings_asset_idx" ON "inventory_holdings" USING btree ("asset_id","from");--> statement-breakpoint
CREATE INDEX "inventory_holdings_employee_idx" ON "inventory_holdings" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "inventory_models_name_idx" ON "inventory_models" USING btree ("name","id");--> statement-breakpoint
CREATE INDEX "inventory_models_category_idx" ON "inventory_models" USING btree ("category_id");--> statement-breakpoint
ALTER TABLE "inventory_assets" ADD CONSTRAINT "inventory_assets_holder_id_employees_id_fk" FOREIGN KEY ("holder_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_assets" ADD CONSTRAINT "inventory_assets_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_holdings" ADD CONSTRAINT "inventory_holdings_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Tags count from here: the first asset takes 00001.
INSERT INTO "inventory_tag_counter" ("id", "last") VALUES (1, 0);
