import { pgTable, sql, text, uniqueIndex, uuid } from "@getbroccoli/sdk/db";
import { customFieldsColumn } from "@getbroccoli/sdk/records";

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
  (table) => [uniqueIndex("example_assets_name_idx").on(table.name)],
);
