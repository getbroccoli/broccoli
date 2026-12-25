import {
  check,
  date,
  index,
  pgTable,
  sql,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "@getbroccoli/sdk/db";

import { HOLDING_OUTCOMES } from "../domain";
import { inventoryAssets, quoted } from "./inventoryAssetsTable";

/** The index that keeps one open holding per asset. */
export const ONE_OPEN_HOLDING_INDEX = "inventory_holdings_one_open_idx";

/**
 * One person's time holding an asset, open while `until` is empty; closing it records how it
 * ended. The migration adds the foreign keys to employees and locations, which another module owns.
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
    /** How the holding ended; empty while it is open. */
    outcome: text("outcome"),
    /** Where a returned asset went back in stock. */
    locationId: uuid("location_id"),
    /** Who handed it out and who took it back; empty when the system did, or that person is gone. */
    handedOutById: uuid("handed_out_by_id"),
    takenBackById: uuid("taken_back_by_id"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** When taking it back was recorded; empty while open, and for one closed before this was kept. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    index("inventory_holdings_asset_idx").on(table.assetId, table.from),
    index("inventory_holdings_employee_idx").on(table.employeeId),
    uniqueIndex(ONE_OPEN_HOLDING_INDEX)
      .on(table.assetId)
      .where(sql`${table.until} is null`),
    check(
      "inventory_holdings_outcome_check",
      sql`${table.outcome} in (${quoted(HOLDING_OUTCOMES)})`,
    ),
    check(
      "inventory_holdings_until_check",
      sql`${table.until} is null or ${table.until} >= ${table.from}`,
    ),
    check(
      "inventory_holdings_closed_check",
      sql`(${table.until} is null) = (${table.outcome} is null)`,
    ),
  ],
);
