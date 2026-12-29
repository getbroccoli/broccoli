ALTER TABLE "instance" ADD COLUMN "ai_receipt_reading_allowed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "record_attachments" ADD COLUMN "sha256" text;--> statement-breakpoint
UPDATE "record_attachments" SET "sha256" = encode(sha256("files"."content"), 'hex') FROM "files" WHERE "files"."id" = "record_attachments"."file_id";--> statement-breakpoint
ALTER TABLE "record_attachments" ALTER COLUMN "sha256" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "record_attachments_sha256_idx" ON "record_attachments" USING btree ("sha256");
