import { index, pgTable, sql, text, timestamp, uniqueIndex, uuid } from "@getbroccoli/sdk/db";

import { inventoryCategories } from "./inventoryCategoriesTable";

/** The unique index on model names in any case, which a taken name fails on. */
export const MODEL_NAME_INDEX = "inventory_models_unique_name_idx";

/** A make of asset, such as MacBook Pro 14: its assets take their category from it. */
export const inventoryModels = pgTable(
  "inventory_models",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    name: text("name").notNull(),
    manufacturer: text("manufacturer"),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => inventoryCategories.id),
    supportContact: text("support_contact"),
    supportInstructions: text("support_instructions"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex(MODEL_NAME_INDEX).on(sql`lower(${table.name})`),
    // The port's default order, title then id, pages through this index.
    index("inventory_models_name_idx").on(table.name, table.id),
    index("inventory_models_category_idx").on(table.categoryId),
  ],
);
