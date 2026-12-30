ALTER TABLE "inventory_assets" ALTER COLUMN "condition" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "inventory_assets" ALTER COLUMN "condition" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_holdings" ALTER COLUMN "condition_out" DROP NOT NULL;