import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Orm, Transact } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { sandboxRepository, sandboxUpkeepRepository } from "../db";
import { SANDBOX_SLOTS, type SandboxSlot } from "../domain";
import type { SandboxDatabases } from "../ports";
import type { SandboxAccess } from "./sandboxAccess";
import type { RunEnding } from "./sandboxRunEnding";

/** Removing sandboxes, and the jobs that stop and remove the ones nobody uses. */
export interface SandboxUpkeep {
  /** Ends any live run, then drops the database and removes the sandbox and its runs. */
  delete(ctx: SecurityContext, input: { sandboxId: string }): Promise<void>;
  /** Job `sandboxes.stopIdleRuns`: ends live runs of sandboxes unused for two hours; system only. */
  stopIdleRuns(ctx: SecurityContext): Promise<void>;
  /** Job `sandboxes.deleteUnusedAgentSandboxes`: deletes agent sandboxes unused for 7 days; system only. */
  deleteUnusedAgentSandboxes(ctx: SecurityContext): Promise<void>;
  /** Job `sandboxes.checkSizes`: ends each released run whose database is above the limit; system only. */
  checkSizes(ctx: SecurityContext): Promise<void>;
  /** Notes browser traffic on the slot's live run; system only. */
  touchSlot(ctx: SecurityContext, slot: SandboxSlot): Promise<void>;
}

/** A sandbox nobody used this long stops; its database stays. */
export const IDLE_STOP_MS = 2 * 60 * 60 * 1000;
/** An agent sandbox nobody used this long, and not running, is deleted. */
export const UNUSED_AGENT_SANDBOX_MS = 7 * 24 * 60 * 60 * 1000;

interface UpkeepDependencies {
  orm: Orm;
  transact: Transact;
  databases: SandboxDatabases;
  logger: Logger;
  clock: () => Date;
  sizeLimit: number;
  ending: RunEnding;
  access: SandboxAccess;
}

export function createSandboxUpkeep(live: UpkeepDependencies): SandboxUpkeep {
  const { orm, transact, databases, logger, clock, sizeLimit, ending, access } = live;
  return {
    async delete(ctx, { sandboxId }) {
      await access.requireSandbox(ctx, sandboxId, "DELETE");
      await deleteSandbox(live, sandboxId);
    },

    async stopIdleRuns(ctx) {
      ctx.requireSystem();
      const cutoff = () => new Date(clock().getTime() - IDLE_STOP_MS);
      const upkeep = sandboxUpkeepRepository(orm);
      for (const { runId, sandboxId } of await upkeep.findIdleRuns(cutoff())) {
        const ended = await transact(async (tx) => {
          const runs = sandboxRepository(tx);
          const sandbox = await runs.lock(sandboxId);
          // New activity, or a newer run, committed since the read wins.
          if (!sandbox || sandbox.lastUsedAt >= cutoff()) return null;
          if ((await runs.findLiveRun(sandboxId))?.id !== runId) return null;
          return ending.endIn(tx, { runId, reason: "IDLE" });
        });
        ending.logEnded([ended]);
      }
    },

    async deleteUnusedAgentSandboxes(ctx) {
      ctx.requireSystem();
      const cutoff = new Date(clock().getTime() - UNUSED_AGENT_SANDBOX_MS);
      const upkeep = sandboxUpkeepRepository(orm);
      for (const sandboxId of await upkeep.findUnusedAgentSandboxes(cutoff)) {
        try {
          await deleteUnusedSandbox(live, sandboxId, cutoff);
        } catch (error) {
          // One failing sandbox doesn't stop the rest; the next run retries it.
          logger.error({ sandboxId, err: (error as Error).name }, "Unused sandbox not deleted");
        }
      }
    },

    async checkSizes(ctx) {
      ctx.requireSystem();
      const runs = sandboxRepository(orm);
      for (const slot of SANDBOX_SLOTS) {
        const run = await runs.findSlotRun(slot);
        // A preparing run's database is being built; prepare checks it.
        if (!run || run.state === "PREPARING") continue;
        const sizeBytes = await databases.sizeBytes(run.sandboxId);
        if (sizeBytes !== null && sizeBytes > sizeLimit) {
          logger.warn(
            { runId: run.id, sandboxId: run.sandboxId, sizeBytes, limitBytes: sizeLimit },
            "Sandbox database above its size limit",
          );
          await ending.end(run.id, "FAILED", ["RELEASING", "READY"]);
        }
      }
    },

    async touchSlot(ctx, slot) {
      ctx.requireSystem();
      const runs = sandboxRepository(orm);
      const current = await runs.findSlotRun(slot);
      if (current) await runs.touch(current.sandboxId, clock());
    },
  };
}

/**
 * Deletes a sandbox in two rerunnable steps: end its live run and clear `preparedAt`, commit; then
 * drop its database and remove its rows, unless a run started meanwhile.
 */
async function deleteSandbox(
  { transact, databases, logger, ending }: UpkeepDependencies,
  sandboxId: string,
): Promise<void> {
  const ended = await transact(async (tx) => {
    const runs = sandboxRepository(tx);
    if (!(await runs.lock(sandboxId))) return null;
    const current = await runs.findLiveRun(sandboxId);
    const stopped =
      current && (await ending.endIn(tx, { runId: current.id, reason: "STOPPED_BY_PERSON" }));
    await runs.clearPreparedAt(sandboxId);
    return stopped ?? null;
  });
  ending.logEnded([ended]);
  const deleted = await transact(async (tx) => {
    const runs = sandboxRepository(tx);
    if (!(await runs.lock(sandboxId))) return false;
    if (await runs.findLiveRun(sandboxId)) {
      throw new ApplicationError("CONFLICT", "This sandbox is running again; stop it first.");
    }
    // Under the lock, as every drop is, after `preparedAt` was cleared and committed.
    await databases.drop(sandboxId);
    await runs.deleteSandbox(sandboxId);
    return true;
  });
  if (deleted) logger.info({ sandboxId }, "Sandbox deleted");
}

/**
 * Deletes a sandbox with no live run, unused since before `cutoff`, in one transaction, so one
 * started or used meanwhile keeps its rows and `preparedAt` untouched.
 */
async function deleteUnusedSandbox(
  { transact, databases, logger }: UpkeepDependencies,
  sandboxId: string,
  cutoff: Date,
): Promise<void> {
  const deleted = await transact(async (tx) => {
    const runs = sandboxRepository(tx);
    const sandbox = await runs.lock(sandboxId);
    if (!sandbox || sandbox.lastUsedAt >= cutoff || (await runs.findLiveRun(sandboxId))) {
      return false;
    }
    await runs.deleteSandbox(sandboxId);
    // Last under the lock: should the commit fail after it, the kept sandbox's reset prepares anew.
    await databases.drop(sandboxId);
    return true;
  });
  if (deleted) logger.info({ sandboxId }, "Sandbox deleted");
}
