import { pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import type { LabelColour } from "@getbroccoli/sdk/records";

/** The colour people gave a record of a type that turns colours on; a record without one has no row. */
export const recordColours = pgTable(
  "record_colours",
  {
    recordType: text("record_type").notNull(),
    /** The canonical id, as the record type registers it. */
    recordId: text("record_id").notNull(),
    colour: text("colour").$type<LabelColour>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.recordType, table.recordId] })],
);
