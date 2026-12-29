CREATE TYPE "public"."agent_token_permission" AS ENUM('PUBLISH');--> statement-breakpoint
ALTER TABLE "agent_tokens" ADD COLUMN "permissions" "agent_token_permission"[] DEFAULT '{}' NOT NULL;