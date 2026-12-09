import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { jsonb } from "@getbroccoli/sdk/db";

import { SANDBOX_SLOTS, type SandboxBuild, STARTING_DATA } from "../domain";

/** CHECK expressions need SQL literals for Drizzle's migration generator. */
export const knownSandboxSlots = sql.raw(SANDBOX_SLOTS.map((slot) => `'${slot}'`).join(", "));

/**
 * A sandbox: a build with its own database on the sandbox server. Its database and role are named
 * after its id, never stored. Users are referenced without foreign keys, like process runs do.
 */
export const sandboxes = pgTable(
  "sandboxes",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    createdBy: text("created_by").notNull(),
    slot: text("slot", { enum: SANDBOX_SLOTS }).notNull(),
    build: jsonb("build").$type<SandboxBuild>().notNull(),
    buildDigest: text("build_digest").notNull(),
    startingData: text("starting_data", { enum: STARTING_DATA }).notNull(),
    /** Live's SecretBox of `{ databasePassword, sandboxKey }`. */
    secrets: text("secrets").notNull(),
    /** Set only when the live run's database was fully prepared; cleared, and committed, before any drop. */
    preparedAt: timestamp("prepared_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    check("sandboxes_slot_known", sql`${table.slot} in (${knownSandboxSlots})`),
    check(
      "sandboxes_starting_data_known",
      sql`${table.startingData} in ('DEMO_DATA', 'LIVE_SETTINGS_WITH_DEMO_PEOPLE', 'MASKED_SNAPSHOT', 'FULL_SNAPSHOT')`,
    ),
  ],
);
