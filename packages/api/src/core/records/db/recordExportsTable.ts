import { sql } from "drizzle-orm";
import { index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { jsonb } from "@getbroccoli/sdk/db";
import type { RecordExportInputValues } from "@getbroccoli/sdk/records";

/** One download of records in a format: who made it, when, and what they answered. */
export const exports = pgTable(
  "exports",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    /** The format's name, such as `expenses.sage_50`; it stays when its module goes. */
    export: text("export").notNull(),
    inputs: jsonb("inputs").$type<RecordExportInputValues>().notNull(),
    /** No foreign key: the export outlives the account of who made it. */
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // Serves a format's past exports, newest first, as its version 7 ids sort by time.
  (table) => [index("exports_export_idx").on(table.export, table.id)],
);

/** The records one export held. */
export const exportRecords = pgTable(
  "export_records",
  {
    exportId: uuid("export_id")
      .notNull()
      .references(() => exports.id, { onDelete: "cascade" }),
    /** No foreign key: an export outlives the records it held. */
    recordId: text("record_id").notNull(),
    /** Its place in the file, from 0. */
    position: integer("position").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.exportId, table.recordId] }),
    index("export_records_record_idx").on(table.recordId),
  ],
);
