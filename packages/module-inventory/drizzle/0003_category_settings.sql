ALTER TABLE "inventory_categories" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_categories" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Seeded categories keep the order they were introduced in. A category added before this stays at 0.
UPDATE "inventory_categories" SET "position" = CASE "id"
	WHEN 'c644eef3-1679-48eb-83f7-9baf79e9a004' THEN 1
	WHEN '86f4746b-29d7-415d-8725-5249c8d9f29e' THEN 2
	WHEN 'bdfb34f3-3533-45ec-9a98-e5923c2b4fb8' THEN 3
	WHEN '00699299-a520-43be-86fc-e8982db70d33' THEN 4
	WHEN '8a0b971d-8385-4989-a76d-892ae705c736' THEN 5
	WHEN '705fb5ad-829a-44aa-8e8e-3b2b9776ef74' THEN 6
	WHEN 'e7aa7c12-47df-4219-a3dc-d482903263a8' THEN 7
	WHEN 'de55c6a6-464b-4258-a4a4-ab26e91b1b43' THEN 8
	ELSE "position"
END;