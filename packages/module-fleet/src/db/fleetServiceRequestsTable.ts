import { pgTable, sql, text, timestamp, uuid } from "@broccoli/sdk/db";

/** A request for service someone sent through the fleet's public form, about nobody. */
export const fleetServiceRequests = pgTable("fleet_service_requests", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text("name").notNull(),
  email: text("email").notNull(),
  details: text("details").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
