import { pgTable, sql, text, timestamp, uuid } from "@getbroccoli/sdk/db";

/** A request for service someone sent through the example's public form, about nobody. */
export const exampleRequests = pgTable("example_requests", {
  id: uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`),
  name: text("name").notNull(),
  email: text("email").notNull(),
  details: text("details").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
