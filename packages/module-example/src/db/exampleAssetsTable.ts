import { pgTable, sql, text, uniqueIndex, uuid } from "@broccoli/sdk/db";

export const exampleAssets = pgTable(
  "example_assets",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    name: text("name").notNull(),
  },
  (table) => [uniqueIndex("example_assets_name_idx").on(table.name)],
);
