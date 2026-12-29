CREATE TABLE "export_records" (
	"export_id" uuid NOT NULL,
	"record_id" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "export_records_export_id_record_id_pk" PRIMARY KEY("export_id","record_id")
);
--> statement-breakpoint
CREATE TABLE "exports" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"export" text NOT NULL,
	"inputs" jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "export_records" ADD CONSTRAINT "export_records_export_id_exports_id_fk" FOREIGN KEY ("export_id") REFERENCES "public"."exports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "export_records_record_idx" ON "export_records" USING btree ("record_id");--> statement-breakpoint
CREATE INDEX "exports_export_idx" ON "exports" USING btree ("export","id");