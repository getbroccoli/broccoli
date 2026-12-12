import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { jsonb } from "@getbroccoli/sdk/db";

import {
  SANDBOX_END_REASONS,
  SANDBOX_RUN_STATES,
  SANDBOX_SLOTS,
  SANDBOX_STARTING_DATABASES,
  type MigrationWitness,
  type RunMigrations,
  type SandboxBuild,
} from "../domain";
import { knownSandboxSlots, sandboxes } from "./sandboxesTable";

/** The partial index that keeps one live run per slot; a second start fails on it. */
export const ONE_LIVE_RUN_PER_SLOT = "sandbox_runs_one_live_per_slot";

/** One run of a sandbox in a slot, from preparing its database until it ends. */
export const sandboxRuns = pgTable(
  "sandbox_runs",
  {
    id: uuid("id").primaryKey(),
    sandboxId: uuid("sandbox_id").notNull(),
    slot: text("slot", { enum: SANDBOX_SLOTS }).notNull(),
    startedBy: text("started_by").notNull(),
    /** The agent connection that started it; no foreign key, as a new connection replaces the old. */
    viaAgentConnection: text("via_agent_connection"),
    build: jsonb("build").$type<SandboxBuild>().notNull(),
    buildDigest: text("build_digest").notNull(),
    baseReleasedBuildId: uuid("base_released_build_id"),
    baseBuildDigest: text("base_build_digest"),
    attestedReleaseIdentity: text("attested_release_identity"),
    migrationWitness: jsonb("migration_witness").$type<MigrationWitness>(),
    state: text("state", { enum: SANDBOX_RUN_STATES }).notNull(),
    startingDatabase: text("starting_database", { enum: SANDBOX_STARTING_DATABASES })
      .notNull()
      .default("FRESH_DATABASE"),
    /** SHA-256 hex of the runner's current credential; null until claimed and once ended. */
    credentialHash: text("credential_hash"),
    /** The release step's outcome, with the journal counts the run's child reported. */
    migrations: jsonb("migrations").$type<RunMigrations>(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    endReason: text("end_reason", { enum: SANDBOX_END_REASONS }),
  },
  (table) => [
    foreignKey({
      name: "sandbox_runs_sandbox_fk",
      columns: [table.sandboxId],
      foreignColumns: [sandboxes.id],
    }),
    uniqueIndex(ONE_LIVE_RUN_PER_SLOT)
      .on(table.slot)
      .where(sql`${table.endedAt} is null`),
    uniqueIndex("sandbox_runs_one_live_per_sandbox")
      .on(table.sandboxId)
      .where(sql`${table.endedAt} is null`),
    check("sandbox_runs_slot_known", sql`${table.slot} in (${knownSandboxSlots})`),
    check(
      "sandbox_runs_state_known",
      sql`${table.state} in ('PREPARING', 'RELEASING', 'READY', 'ENDED', 'FAILED')`,
    ),
    check(
      "sandbox_runs_starting_database_known",
      sql`${table.startingDatabase} in ('FRESH_DATABASE', 'KEPT_DATABASE', 'FRESH_DATABASE_AFTER_CHANGED_MIGRATION')`,
    ),
    check(
      "sandbox_runs_end_reason_known",
      sql`${table.endReason} in ('STOPPED_BY_PERSON', 'IDLE', 'RESET', 'SLOT_TAKEN', 'FAILED', 'LIVE_REVERTED')`,
    ),
    check(
      "sandbox_runs_ended_together",
      sql`num_nonnulls(${table.endedAt}, ${table.endReason}) in (0, 2)`,
    ),
  ],
);
