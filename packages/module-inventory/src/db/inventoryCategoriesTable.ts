import { boolean, integer, pgTable, sql, text, uniqueIndex, uuid } from "@getbroccoli/sdk/db";

/** The unique index on category names in any case, which a taken name fails on. */
export const CATEGORY_NAME_INDEX = "inventory_categories_name_idx";

/** What kind of thing an asset is. Seeded, then renamed, reordered and made inactive in Settings. */
export const inventoryCategories = pgTable(
  "inventory_categories",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    active: boolean("active").notNull().default(true),
    position: integer("position").notNull().default(0),
  },
  (table) => [uniqueIndex(CATEGORY_NAME_INDEX).on(sql`lower(${table.name})`)],
);
