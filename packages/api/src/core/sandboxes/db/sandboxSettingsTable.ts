import { sql } from "drizzle-orm";
import { boolean, check, pgTable } from "drizzle-orm/pg-core";

/** The one row of company-wide preview settings; a missing row reads as every setting off. */
export const sandboxSettings = pgTable(
  "sandbox_settings",
  {
    id: boolean("id").primaryKey().default(true),
    /** While on, every fresh preview starts from a copy of live's data. Only a build owner changes it. */
    liveCopy: boolean("live_copy").notNull().default(false),
  },
  (table) => [check("sandbox_settings_singleton", sql`${table.id}`)],
);
