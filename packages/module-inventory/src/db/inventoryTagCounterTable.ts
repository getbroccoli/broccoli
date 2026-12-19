import { check, integer, pgTable, sql } from "@getbroccoli/sdk/db";

/** The last number a new asset's tag took; one row, seeded at 0. */
export const inventoryTagCounter = pgTable(
  "inventory_tag_counter",
  {
    id: integer("id").primaryKey().default(1),
    last: integer("last").notNull().default(0),
  },
  (table) => [check("inventory_tag_counter_one_row", sql`${table.id} = 1`)],
);
