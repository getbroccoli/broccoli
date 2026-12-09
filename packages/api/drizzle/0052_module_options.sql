CREATE TABLE "module_options" (
	"module_id" text PRIMARY KEY NOT NULL,
	"values" jsonb DEFAULT '{}'::jsonb NOT NULL
);
