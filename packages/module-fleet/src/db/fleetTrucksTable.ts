import { pgTable, sql, text, uniqueIndex, uuid } from "@broccoli/sdk/db";

/** A truck of the fleet; about nobody, so every read grant on trucks reaches it. */
export const fleetTrucks = pgTable(
  "fleet_trucks",
  {
    id: uuid("id")
      .primaryKey()
      .default(sql`uuidv7()`),
    plate: text("plate").notNull(),
  },
  (table) => [uniqueIndex("fleet_trucks_plate_idx").on(table.plate)],
);
