import {
  bigint,
  char,
  check,
  date,
  index,
  integer,
  pgTable,
  sql,
  text,
  uuid,
} from "@getbroccoli/sdk/db";

import { exampleAssets } from "./exampleAssetsTable";

/** The statuses an item moves through, as the record port's choice options name them. */
export const ITEM_STATUSES = ["planned", "active", "done"] as const;

export const exampleItems = pgTable(
  "example_items",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    reference: text("reference").notNull(),
    assetId: uuid("asset_id").references(() => exampleAssets.id, { onDelete: "set null" }),
    // The fixture migration references employees without importing core's table.
    assigneeId: uuid("assignee_id"),
    // A company location; its migration clears it when the location is deleted, as for employees.
    locationId: uuid("location_id"),
    coordinatorId: uuid("coordinator_id"),
    date: date("date"),
    status: text("status", { enum: ITEM_STATUSES }).notNull(),
    notes: text("notes"),
    points: integer("points"),
    costMinor: bigint("cost_minor", { mode: "bigint" }),
    costCurrency: char("cost_currency", { length: 3 }),
    shared: text("shared").notNull().default("true"),
    memberIds: uuid("member_ids")
      .array()
      .notNull()
      .default(sql`'{}'`),
  },
  (table) => [
    // The port's default order, title then id, pages through this index.
    index("example_items_reference_idx").on(table.reference, table.id),
    index("example_items_assignee_idx").on(table.assigneeId),
    index("example_items_coordinator_idx").on(table.coordinatorId),
    index("example_items_date_idx").on(table.date),
    // Removing an asset clears its items' asset through this index.
    index("example_items_asset_idx").on(table.assetId),
    index("example_items_location_idx").on(table.locationId),
    check(
      "example_items_status_check",
      sql`${table.status} in (${sql.raw(ITEM_STATUSES.map((status) => `'${status}'`).join(", "))})`,
    ),
    check(
      "example_items_cost_pair_check",
      sql`(${table.costMinor} is null and ${table.costCurrency} is null) or (${table.costMinor} is not null and ${table.costCurrency} is not null)`,
    ),
  ],
);
