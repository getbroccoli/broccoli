import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { jsonb } from "@getbroccoli/sdk/db";

import { SANDBOX_SLOTS, type SandboxBuild, STARTING_DATA } from "../domain";

/** CHECK expressions need SQL literals for Drizzle's migration generator. */
export const knownSandboxSlots = sql.raw(SANDBOX_SLOTS.map((slot) => `'${slot}'`).join(", "));

/** A person's agents share one preview: every sandbox is in the agent slot. */
export const ONE_PREVIEW_PER_PERSON = "sandboxes_one_agent_preview_per_person";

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
    /** The build digest the agent marked ready; a start of another digest clears it. */
    readyDigest: text("ready_digest"),
    /** The agent's note on what the ready version adds, and when it marked it; read only beside `readyDigest`. */
    readyNote: text("ready_note"),
    readyAt: timestamp("ready_at", { withTimezone: true }),
    startingData: text("starting_data", { enum: STARTING_DATA }).notNull(),
    /** Live's SecretBox of `{ databasePassword, sandboxKey }`. */
    secrets: text("secrets").notNull(),
    /** Set only when the live run's database was fully prepared; cleared, and committed, before any drop. */
    preparedAt: timestamp("prepared_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex(ONE_PREVIEW_PER_PERSON).on(table.createdBy),
    check("sandboxes_slot_known", sql`${table.slot} in (${knownSandboxSlots})`),
    check(
      "sandboxes_starting_data_known",
      sql`${table.startingData} in ('DEMO_DATA', 'LIVE_SETTINGS_WITH_DEMO_PEOPLE', 'MASKED_SNAPSHOT', 'FULL_SNAPSHOT')`,
    ),
  ],
);
