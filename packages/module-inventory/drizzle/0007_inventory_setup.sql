CREATE TABLE "inventory_setup" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"finished_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_setup_one_row" CHECK ("inventory_setup"."id" = 1)
);
