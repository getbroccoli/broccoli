-- A fresh workspace that runs Inventory starts with these categories; their ids are fixed, as the asset custom fields shown for a category name them.
INSERT INTO "inventory_categories" ("id", "name", "position") VALUES
	('c644eef3-1679-48eb-83f7-9baf79e9a004', 'Electronic device', 1),
	('86f4746b-29d7-415d-8725-5249c8d9f29e', 'Office equipment', 2),
	('bdfb34f3-3533-45ec-9a98-e5923c2b4fb8', 'Furniture', 3),
	('00699299-a520-43be-86fc-e8982db70d33', 'Uniform and workwear', 4),
	('8a0b971d-8385-4989-a76d-892ae705c736', 'Vehicle', 5),
	('705fb5ad-829a-44aa-8e8e-3b2b9776ef74', 'Software licence', 6),
	('e7aa7c12-47df-4219-a3dc-d482903263a8', 'Keys and access cards', 7),
	('de55c6a6-464b-4258-a4a4-ab26e91b1b43', 'Other', 8);
