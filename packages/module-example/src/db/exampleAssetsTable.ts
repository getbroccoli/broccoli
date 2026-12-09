import { pgTable, sql, text, uniqueIndex, uuid } from "@getbroccoli/sdk/db";
import { customFieldsColumn } from "@getbroccoli/sdk/records";

/** The unique index on asset names, which a taken name fails on. */
export const ASSET_NAME_INDEX = "example_assets_name_idx";

export const exampleAssets = pgTable(
  "example_assets",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    name: text("name").notNull(),
    /** Custom field values by field id, as core's custom fields check them. */
    fields: customFieldsColumn(),
  },
  (table) => [uniqueIndex(ASSET_NAME_INDEX).on(table.name)],
);
