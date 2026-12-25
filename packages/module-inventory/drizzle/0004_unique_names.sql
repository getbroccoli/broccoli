DROP INDEX "inventory_assets_tag_idx";--> statement-breakpoint
DROP INDEX "inventory_categories_name_idx";--> statement-breakpoint
-- Values alike in any case get a number, such as "BR-0001 (2)": the oldest keeps its value, and nothing is deleted.
-- Seeded categories, whose ids are not uuidv7, are older than any added since.
DO $$
DECLARE
	target record;
	twin record;
	place integer;
	suffix text;
	candidate text;
	taken boolean;
BEGIN
	FOR target IN SELECT * FROM (VALUES
		('inventory_assets', 'tag', 40, 'created_at, id'),
		('inventory_models', 'name', 200, 'created_at, id'),
		('inventory_categories', 'name', 60, 'uuid_extract_version(id) = 7, id')
	) AS targets (table_name, column_name, max_length, oldest_first)
	LOOP
		FOR twin IN EXECUTE format(
			'SELECT id, value FROM (SELECT id, %1$I AS value, row_number() OVER (PARTITION BY lower(%1$I) ORDER BY %3$s) AS nth, row_number() OVER (ORDER BY %3$s) AS age FROM %2$I) AS ranked WHERE nth > 1 ORDER BY age',
			target.column_name, target.table_name, target.oldest_first
		)
		LOOP
			place := 2;
			LOOP
				suffix := ' (' || place || ')';
				candidate := rtrim(left(twin.value, target.max_length - length(suffix))) || suffix;
				EXECUTE format('SELECT EXISTS (SELECT FROM %I WHERE lower(%I) = lower($1))', target.table_name, target.column_name)
					INTO taken USING candidate;
				EXIT WHEN NOT taken;
				place := place + 1;
			END LOOP;
			EXECUTE format('UPDATE %I SET %I = $1 WHERE id = $2', target.table_name, target.column_name)
				USING candidate, twin.id;
		END LOOP;
	END LOOP;
END $$;--> statement-breakpoint
UPDATE "inventory_assets" SET "title" = "inventory_models"."name" || ' · ' || "inventory_assets"."tag"
	FROM "inventory_models"
	WHERE "inventory_models"."id" = "inventory_assets"."model_id"
	AND "inventory_assets"."title" <> "inventory_models"."name" || ' · ' || "inventory_assets"."tag";--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_models_unique_name_idx" ON "inventory_models" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_assets_tag_idx" ON "inventory_assets" USING btree (lower("tag"));--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_categories_name_idx" ON "inventory_categories" USING btree (lower("name"));