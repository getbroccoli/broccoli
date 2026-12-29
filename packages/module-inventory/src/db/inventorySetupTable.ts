import { check, integer, pgTable, sql, timestamp } from "@getbroccoli/sdk/db";

/** When the company first finished setting up inventory; one row, absent until then. */
export const inventorySetup = pgTable(
  "inventory_setup",
  {
    id: integer("id").primaryKey().default(1),
    finishedAt: timestamp("finished_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [check("inventory_setup_one_row", sql`${table.id} = 1`)],
);
