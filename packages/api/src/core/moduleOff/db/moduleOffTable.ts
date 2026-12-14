import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { MODULE_OFF_CAUSES, MODULE_STOP_REASONS_STORED } from "../domain/moduleOff";

/**
 * One row per optional module that is off: turned off by an admin, or stopped working at a start.
 * A stopped row applies only to its package digest on its Broccoli release.
 */
export const moduleOff = pgTable("module_off", {
  moduleId: text("module_id").primaryKey(),
  cause: text("cause", { enum: MODULE_OFF_CAUSES }).notNull(),
  /** Null for an admin's row. */
  reason: text("reason", { enum: MODULE_STOP_REASONS_STORED }),
  /** The package and release a stopped row applies to; null for an admin's row. */
  digest: text("digest"),
  release: text("release"),
  /** A safe code, such as a refusal reason or a migration failure and its SQLSTATE. */
  detail: text("detail"),
  offAt: timestamp("off_at", { withTimezone: true }).notNull().defaultNow(),
  /** When the owners were told it stopped working; null until then. */
  notifiedAt: timestamp("notified_at", { withTimezone: true }),
});
