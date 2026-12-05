import { ApplicationError } from "@broccoli/sdk";
import type { Logger } from "@broccoli/sdk";
import type { Transact } from "@broccoli/sdk/db";
import type { JobQueue } from "@broccoli/sdk/jobs";

import { sandboxRepository } from "../db";
import type { SandboxEndReason, SandboxRunState } from "../domain";

/**
 * Ends a run under its sandbox's lock, clearing its credential and queueing the end of its login;
 * only from one of `from` when given, and never a run that has ended.
 */
export type EndRun = (
  runId: string,
  reason: SandboxEndReason,
  from?: readonly SandboxRunState[],
) => Promise<void>;

export function createRunEnding({
  transact,
  jobs,
  logger,
  clock,
}: {
  transact: Transact;
  jobs: JobQueue;
  logger: Logger;
  clock: () => Date;
}): EndRun {
  return async (runId, reason, from) => {
    const ended = await transact(async (tx) => {
      const runs = sandboxRepository(tx);
      const run = await runs.findRun(runId);
      if (!run) {
        throw new ApplicationError("NOT_FOUND", "This sandbox run doesn't exist.");
      }
      await runs.lock(run.sandboxId);
      const current = await runs.findRun(runId);
      if (
        (from && !from.includes(current!.state)) ||
        !(await runs.endRun(runId, reason, clock()))
      ) {
        return false;
      }
      await jobs.send(tx, "sandboxes.endLogin", { sandboxId: run.sandboxId });
      tx.publish("sandboxes.run_ended", { runId, slot: run.slot });
      return true;
    });
    if (ended) {
      logger.info({ runId, reason }, "Sandbox run ended");
    }
  };
}
