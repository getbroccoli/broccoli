import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { ormOf, type Orm, type Tx } from "@getbroccoli/sdk/db";

import { sandboxRuns } from "./sandboxRunsTable";
import { sandboxes } from "./sandboxesTable";

/** What the upkeep jobs read: the idle runs to stop and the sandboxes nobody uses. */
export interface SandboxUpkeepRepository {
  /** Live runs whose sandbox was last used before `cutoff`. */
  findIdleRuns(cutoff: Date): Promise<{ runId: string; sandboxId: string }[]>;
  /** Agent-slot sandboxes without a live run, last used before `cutoff`. */
  findUnusedAgentSandboxes(cutoff: Date): Promise<string[]>;
}

export function sandboxUpkeepRepository(db: Orm | Tx): SandboxUpkeepRepository {
  const orm = () => ormOf(db);
  return {
    async findIdleRuns(cutoff) {
      return orm()
        .select({ runId: sandboxRuns.id, sandboxId: sandboxes.id })
        .from(sandboxRuns)
        .innerJoin(sandboxes, eq(sandboxes.id, sandboxRuns.sandboxId))
        .where(and(isNull(sandboxRuns.endedAt), lt(sandboxes.lastUsedAt, cutoff)));
    },
    async findUnusedAgentSandboxes(cutoff) {
      const rows = await orm()
        .select({ id: sandboxes.id })
        .from(sandboxes)
        .where(
          and(
            eq(sandboxes.slot, "AGENT"),
            lt(sandboxes.lastUsedAt, cutoff),
            sql`not exists (select 1 from ${sandboxRuns} where ${sandboxRuns.sandboxId} = ${sandboxes.id} and ${sandboxRuns.endedAt} is null)`,
          ),
        );
      return rows.map(({ id }) => id);
    },
  };
}
