import {
  bigint,
  char,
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
import { customFieldsColumn } from "@getbroccoli/sdk/records";

import { ASSET_CONDITIONS, ASSET_STATUSES } from "../domain";
import { inventoryModels } from "./inventoryModelsTable";

/** The unique index on tags in any case, which a taken tag fails on. */
export const ASSET_TAG_INDEX = "inventory_assets_tag_idx";

/**
 * One thing the company owns. The migration adds the foreign keys to employees and locations,
 * which other modules own.
 */
export const inventoryAssets = pgTable(
  "inventory_assets",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    /** "<model name> · <tag>", kept in step with both, so lists search and sort it. */
    title: text("title").notNull(),
    tag: text("tag").notNull(),
    modelId: uuid("model_id")
      .notNull()
      .references(() => inventoryModels.id),
    serialNumber: text("serial_number"),
    status: text("status", { enum: ASSET_STATUSES }).notNull().default("IN_STOCK"),
    condition: text("condition", { enum: ASSET_CONDITIONS }).notNull().default("GOOD"),
    holderId: uuid("holder_id"),
    holderSince: date("holder_since", { mode: "string" }),
    returnBy: date("return_by", { mode: "string" }),
    /** Whom a reserved asset waits for, until `reservedFrom`; removing the person clears it. */
    reservedForId: uuid("reserved_for_id"),
    reservedFrom: date("reserved_from", { mode: "string" }),
    locationId: uuid("location_id"),
    purchaseDate: date("purchase_date", { mode: "string" }),
    purchasePriceMinor: bigint("purchase_price_minor", { mode: "bigint" }),
    purchasePriceCurrency: char("purchase_price_currency", { length: 3 }),
    warrantyUntil: date("warranty_until", { mode: "string" }),
    notes: text("notes"),
    /** Custom field values by field id, as core's custom fields check them. */
    fields: customFieldsColumn(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex(ASSET_TAG_INDEX).on(sql`lower(${table.tag})`),
    // The port's default order, title then id, pages through this index.
    index("inventory_assets_title_idx").on(table.title, table.id),
    index("inventory_assets_model_idx").on(table.modelId),
    index("inventory_assets_holder_idx").on(table.holderId),
    index("inventory_assets_location_idx").on(table.locationId),
    check("inventory_assets_status_check", sql`${table.status} in (${quoted(ASSET_STATUSES)})`),
    check(
      "inventory_assets_condition_check",
      sql`${table.condition} in (${quoted(ASSET_CONDITIONS)})`,
    ),
    check(
      "inventory_assets_purchase_price_pair_check",
      sql`(${table.purchasePriceMinor} is null) = (${table.purchasePriceCurrency} is null)`,
    ),
    // An assigned asset is with its holder, never kept at a location.
    check(
      "inventory_assets_assigned_nowhere_check",
      sql`${table.status} <> 'ASSIGNED' or ${table.locationId} is null`,
    ),
  ],
);

/** `values` as a SQL list of string literals, for a check on a column of known codes. */
export function quoted(values: readonly string[]) {
  return sql.raw(values.map((value) => `'${value}'`).join(", "));
}
