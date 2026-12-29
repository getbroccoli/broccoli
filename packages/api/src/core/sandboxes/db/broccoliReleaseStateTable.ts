import { sql } from "drizzle-orm";
import { boolean, check, pgTable, text } from "drizzle-orm/pg-core";

/** The one row noting the Broccoli release whose start last served this instance. */
export const broccoliReleaseState = pgTable(
  "broccoli_release_state",
  {
    id: boolean("id").primaryKey().default(true),
    lastServedRelease: text("last_served_release"),
  },
  (table) => [check("broccoli_release_state_singleton", sql`${table.id}`)],
);
