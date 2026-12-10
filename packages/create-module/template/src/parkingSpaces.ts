import { pgTable, sql, text, timestamp, uuid } from "@getbroccoli/sdk/db";

/** The module's own table, which `drizzle/0000_parking.sql` creates. */
export const parkingSpaces = pgTable("parking_spaces", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  label: text("label").notNull().unique(),
  description: text("description"),
  holderId: uuid("holder_id"),
  assignedById: uuid("assigned_by_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A parking space's row. */
export type Space = typeof parkingSpaces.$inferSelect;
