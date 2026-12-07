import { boolean, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { jsonb } from "@broccoli/sdk/db";

import { STARTING_DATA, type SandboxBuild } from "../domain";

/** An immutable approval whose tested-run provenance survives sandbox deletion. */
export const moduleBuilds = pgTable(
  "module_builds",
  {
    id: uuid("id").primaryKey(),
    build: jsonb("build").$type<SandboxBuild & { releaseIdentity: string }>().notNull(),
    buildDigest: text("build_digest").notNull(),
    testedInRun: uuid("tested_in_run").notNull().unique(),
    sandboxName: text("sandbox_name").notNull(),
    startingData: text("starting_data", { enum: STARTING_DATA }).notNull(),
    startedByAgent: boolean("started_by_agent").notNull(),
    approvedBy: text("approved_by").notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true }).notNull(),
    baseReleasedBuildId: uuid("base_released_build_id"),
    baseBuildDigest: text("base_build_digest").notNull(),
  },
  (table) => [index("module_builds_approved_order").on(table.approvedAt, table.id)],
);

export type ModuleBuild = typeof moduleBuilds.$inferSelect;
