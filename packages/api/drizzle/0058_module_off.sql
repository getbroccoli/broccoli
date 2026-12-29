CREATE TABLE "module_off" (
	"module_id" text PRIMARY KEY NOT NULL,
	"cause" text NOT NULL,
	"reason" text,
	"digest" text,
	"release" text,
	"detail" text,
	"off_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notified_at" timestamp with time zone
);
