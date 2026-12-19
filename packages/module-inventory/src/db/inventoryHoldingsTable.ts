import { date, index, pgTable, sql, text, timestamp, uuid } from "@getbroccoli/sdk/db";

import { inventoryAssets } from "./inventoryAssetsTable";

/**
 * One person's time holding an asset, open while `until` is empty. The migration adds the foreign
 * key to employees, which another module owns.
 */
export const inventoryHoldings = pgTable(
  "inventory_holdings",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => inventoryAssets.id),
    employeeId: uuid("employee_id").notNull(),
    /** What a link to the holding shows, written when the asset is handed out. */
    title: text("title").notNull(),
    from: date("from", { mode: "string" }).notNull(),
    until: date("until", { mode: "string" }),
    returnBy: date("return_by", { mode: "string" }),
    conditionOut: text("condition_out").notNull(),
    conditionIn: text("condition_in"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("inventory_holdings_asset_idx").on(table.assetId, table.from),
    index("inventory_holdings_employee_idx").on(table.employeeId),
  ],
);
