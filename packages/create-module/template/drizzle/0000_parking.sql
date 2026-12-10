CREATE TABLE "parking_spaces" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"label" text NOT NULL,
	"description" text,
	"holder_id" uuid,
	"assigned_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parking_spaces_label_unique" UNIQUE("label")
);
--> statement-breakpoint
CREATE TABLE "parking_bookings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"label" text NOT NULL,
	"space_id" uuid NOT NULL,
	"booker_id" uuid NOT NULL,
	"day" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parking_bookings_space_day_unique" UNIQUE("space_id","day")
);
--> statement-breakpoint
ALTER TABLE "parking_bookings" ADD CONSTRAINT "parking_bookings_space_id_parking_spaces_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."parking_spaces"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE TABLE "parking_rules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text DEFAULT 'Parking rules' NOT NULL,
	"ask_to_confirm" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
-- The one rules row; its id is RULES_ID in src/parkingRules.ts.
INSERT INTO "parking_rules" ("id") VALUES ('fa30b097-208a-4176-b00c-23d6f00f4598');
