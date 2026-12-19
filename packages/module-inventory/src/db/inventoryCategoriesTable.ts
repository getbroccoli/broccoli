import { boolean, integer, pgTable, text, uniqueIndex, uuid } from "@getbroccoli/sdk/db";

/** What kind of thing an asset is. Seeded, then renamed, reordered and made inactive in Settings. */
export const inventoryCategories = pgTable(
  "inventory_categories",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    active: boolean("active").notNull().default(true),
    position: integer("position").notNull().default(0),
  },
  (table) => [uniqueIndex("inventory_categories_name_idx").on(table.name)],
);
