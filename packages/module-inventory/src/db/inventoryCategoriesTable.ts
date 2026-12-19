import { integer, pgTable, text, uniqueIndex, uuid } from "@getbroccoli/sdk/db";

/** What kind of thing an asset is, such as Vehicle; seeded with fixed ids and read-only for now. */
export const inventoryCategories = pgTable(
  "inventory_categories",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [uniqueIndex("inventory_categories_name_idx").on(table.name)],
);
