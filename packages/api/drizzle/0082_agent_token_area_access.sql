ALTER TABLE "agent_tokens" ADD COLUMN "write_modules" text[];--> statement-breakpoint
-- A token keeps the access it has: one that could change things still can, in each of its areas.
UPDATE "agent_tokens" SET "write_modules" = CASE WHEN "access" = 'READ_AND_WRITE' THEN "modules" ELSE '{}'::text[] END;--> statement-breakpoint
ALTER TABLE "agent_tokens" ALTER COLUMN "write_modules" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_tokens" DROP COLUMN "access";--> statement-breakpoint
DROP TYPE "public"."agent_token_access";
