import type { SecurityContext } from "@getbroccoli/sdk/security";

import { sandboxRepository } from "../db";
import { requireBuildOwner } from "../domain";
import type { SandboxDatabases } from "../ports";
import { newRun } from "./sandboxRunValues";
import { startRunIn, type StartsDependencies } from "./sandboxStarts";

/** The company-wide switch that makes every fresh preview start from a copy of live's data. */
export interface SandboxLiveCopy {
  /** The switch; owner only, never an agent. */
  previewSettings(ctx: SecurityContext): Promise<{ liveCopy: boolean }>;
  /** Turns the switch on or off; owner only, never an agent. */
  setPreviewLiveCopy(ctx: SecurityContext, input: { on: boolean }): Promise<{ liveCopy: boolean }>;
}

const REFUSAL = "Only the owner can change how previews use live data.";

export function createSandboxLiveCopy(
  live: StartsDependencies & { databases: SandboxDatabases },
): SandboxLiveCopy {
  const { orm, transact, logger } = live;
  return {
    async previewSettings(ctx) {
      requireBuildOwner(ctx, REFUSAL);
      return { liveCopy: await sandboxRepository(orm).readLiveCopy({ lock: "none" }) };
    },

    async setPreviewLiveCopy(ctx, { on }) {
      const { userId } = requireBuildOwner(ctx, REFUSAL);
      await transact(async (tx) => {
        const runs = sandboxRepository(tx);
        // The settings row comes before any sandbox lock, so a start never waits on a turn-off.
        await runs.readLiveCopy({ lock: "update" });
        await runs.setLiveCopy(on);
      });
      // After the switch committed: a start from here on makes demo data, so no new copy appears.
      const dropped = on ? 0 : await dropCopies(live);
      logger.info(
        { userId, on, ...(!on && { droppedSandboxes: dropped }) },
        "Preview live copy changed",
      );
      return { liveCopy: on };
    },
  };
}

/**
 * Drops every stored copy of live, each under its sandbox lock: the sandbox goes back to demo data,
 * a running copy ends and starts again on demo data. A failed drop keeps its sandbox a copy, so the
 * next turning off retries it.
 */
async function dropCopies(live: StartsDependencies & { databases: SandboxDatabases }) {
  const { orm, transact, databases, builds, ending, clock, logger } = live;
  let dropped = 0;
  for (const sandboxId of await sandboxRepository(orm).findCopyIds()) {
    const result = await transact(async (tx) => {
      const runs = sandboxRepository(tx);
      // Before the sandbox lock, as every change to starting data does; a switch turned on again keeps its copies.
      if (await runs.readLiveCopy({ lock: "share" })) return null;
      const sandbox = await runs.lock(sandboxId);
      if (sandbox?.startingData !== "FULL_SNAPSHOT") return null;
      const current = await runs.findLiveRun(sandboxId);
      const ended =
        current && (await ending.endIn(tx, { runId: current.id, reason: "LIVE_COPY_TURNED_OFF" }));
      await runs.setStartingData(sandboxId, "DEMO_DATA");
      await runs.clearPreparedAt(sandboxId);
      // Under the lock, as every drop is; should the commit fail, the sandbox stays a copy.
      await databases.drop(sandboxId);
      if (!current) return { ended, next: null };
      const selected = await builds.stored(tx, sandbox);
      const starter = { startedBy: sandbox.createdBy, viaAgentConnection: null };
      const next = newRun(sandbox, selected, starter, clock());
      await startRunIn(live, tx, next, "DEMO_DATA");
      return { ended, next };
    });
    if (!result) continue;
    dropped++;
    ending.logEnded([result.ended]);
    logger.info(
      { sandboxId, endedRunId: result.ended?.runId, newRunId: result.next?.id },
      "Sandbox copy dropped",
    );
  }
  return dropped;
}
