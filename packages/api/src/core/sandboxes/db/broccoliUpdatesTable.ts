import { sql } from "drizzle-orm";
import { check, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { UPDATE_STATUSES, type UpdateBackupIdentity } from "../domain";

/** One Broccoli update that changed the database schema, from the backup taken before core's migrations. */
export const broccoliUpdates = pgTable(
  "broccoli_updates",
  {
    id: uuid("id").primaryKey(),
    fromRelease: text("from_release").notNull(),
    toRelease: text("to_release").notNull(),
    backupIdentity: jsonb("backup_identity").$type<UpdateBackupIdentity>().notNull(),
    status: text("status", { enum: UPDATE_STATUSES }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    servedAt: timestamp("served_at", { withTimezone: true }),
    rolledBackAt: timestamp("rolled_back_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("broccoli_updates_one_started")
      .on(sql`(true)`)
      .where(sql`${table.status} = 'UPDATE_STARTED'`),
    check(
      "broccoli_updates_status",
      sql`${table.status} in ('UPDATE_STARTED', 'UPDATE_SERVED', 'UPDATE_ROLLED_BACK')`,
    ),
  ],
);

export type BroccoliUpdate = typeof broccoliUpdates.$inferSelect;
