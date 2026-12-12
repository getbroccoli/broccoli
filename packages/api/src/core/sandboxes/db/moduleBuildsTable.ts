import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { jsonb } from "@getbroccoli/sdk/db";

import {
  type FailedMigration,
  type ReleaseRevert,
  STARTING_DATA,
  type SandboxBuild,
} from "../domain";

export const ONE_RELEASE_IN_PROGRESS = "module_builds_one_release_in_progress";

const RELEASE_PHASES = [
  "RELEASE_REQUESTED",
  "RELEASE_REFUSED",
  "RELEASE_ACTIVATED",
  "RELEASED",
  "RELEASE_FAILED",
  "RELEASE_REVERTED",
] as const;

/** One publish attempt and its release. Sandbox deletion leaves the tested-run provenance intact. */
export const moduleBuilds = pgTable(
  "module_builds",
  {
    id: uuid("id").primaryKey(),
    build: jsonb("build").$type<SandboxBuild & { releaseIdentity: string }>().notNull(),
    buildDigest: text("build_digest").notNull(),
    testedInRun: uuid("tested_in_run").notNull(),
    sandboxName: text("sandbox_name").notNull(),
    startingData: text("starting_data", { enum: STARTING_DATA }).notNull(),
    startedByAgent: boolean("started_by_agent").notNull(),
    approvedBy: text("approved_by").notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }).notNull(),
    baseReleasedBuildId: uuid("base_released_build_id"),
    baseBuildDigest: text("base_build_digest").notNull(),
    module: text("module").notNull(),
    version: text("version").notNull(),
    /** The agent's note on what this version adds, copied from the preview when publish was asked. */
    note: text("note"),
    releaseId: uuid("release_id").unique(),
    releaseRequestedBy: text("release_requested_by"),
    releaseRequestedAt: timestamp("release_requested_at", { withTimezone: true }),
    phase: text("phase", { enum: RELEASE_PHASES }),
    failure: text("failure"),
    failedMigration: jsonb("failed_migration").$type<FailedMigration>(),
    activationOrder: bigint("activation_order", { mode: "bigint" }).unique(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    historyCutoff: bigint("history_cutoff", { mode: "bigint" }),
    revert: jsonb("revert").$type<ReleaseRevert>(),
  },
  (table) => [
    index("module_builds_approved_order").on(table.approvedAt, table.id),
    uniqueIndex(ONE_RELEASE_IN_PROGRESS)
      .on(sql`(true)`)
      .where(
        sql`${table.phase} in ('RELEASE_REQUESTED', 'RELEASE_ACTIVATED')
          or (${table.phase} = 'RELEASED' and ${table.revert} is not null
            and ${table.revert}->>'refusal' is null and ${table.revert}->>'revertedAt' is null)`,
      ),
  ],
);

export type ModuleBuild = typeof moduleBuilds.$inferSelect;
