DROP INDEX "list_views_user_list_created_idx";--> statement-breakpoint
ALTER TABLE "list_views" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "list_views" SET "position" = ranked.ordinal
FROM (
  SELECT "id", (row_number() OVER (PARTITION BY "user_id", "list_id" ORDER BY "created_at", "id"))::int AS ordinal
  FROM "list_views"
) AS ranked
WHERE "list_views"."id" = ranked."id";--> statement-breakpoint
CREATE INDEX "list_views_user_list_position_idx" ON "list_views" USING btree ("user_id","list_id","position","created_at","id");
