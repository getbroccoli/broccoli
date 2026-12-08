import { pgTable, sql, text, uniqueIndex, uuid } from "@broccoli/sdk/db";

/** The unique index on asset names, which a taken name fails on. */
export const ASSET_NAME_INDEX = "example_assets_name_idx";

export const exampleAssets = pgTable(
  "example_assets",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    name: text("name").notNull(),
  },
  (table) => [uniqueIndex(ASSET_NAME_INDEX).on(table.name)],
);
