import { boolean, pgTable, text, uuid } from "@getbroccoli/sdk/db";

/** The one rules row's id, which `drizzle/0000_parking.sql` inserts and the rules page names. */
export const RULES_ID = "fa30b097-208a-4176-b00c-23d6f00f4598";

/** The module's settings: one row, because the module behaves one way at a time. */
export const parkingRules = pgTable("parking_rules", {
  id: uuid("id").primaryKey(),
  /** The row's title, as the record port names it. */
  name: text("name").notNull().default("Parking rules"),
  askToConfirm: boolean("ask_to_confirm").notNull().default(true),
});

/** A rules row. */
export type Rules = typeof parkingRules.$inferSelect;
