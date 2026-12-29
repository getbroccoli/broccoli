CREATE TABLE "list_views" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" text NOT NULL,
	"list_id" text NOT NULL,
	"built_in" text,
	"name" text,
	"hidden" boolean DEFAULT false NOT NULL,
	"chips" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "list_views" ADD CONSTRAINT "list_views_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "list_views_name_unique" ON "list_views" USING btree ("user_id","list_id",lower("name")) WHERE "list_views"."hidden" = false and "list_views"."name" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "list_views_built_in_unique" ON "list_views" USING btree ("user_id","list_id","built_in") WHERE "list_views"."built_in" is not null;