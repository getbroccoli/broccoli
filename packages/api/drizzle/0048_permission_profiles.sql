CREATE TABLE "permission_profiles" (
	"key" text PRIMARY KEY NOT NULL,
	"built_in" boolean NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"label" text NOT NULL,
	"description" text,
	"added" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"removed" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"operations_added" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"operations_removed" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "permission_profiles_label_unique" ON "permission_profiles" USING btree (lower("label"));
