import { ApplicationError } from "@getbroccoli/sdk";
import type { Logger } from "@getbroccoli/sdk";
import type { Transact, Tx } from "@getbroccoli/sdk/db";
import type { JobQueue } from "@getbroccoli/sdk/jobs";

import { sandboxRepository } from "../db";
import type { RunMigrations, SandboxEndReason, SandboxRunState } from "../domain";

/**
 * Ends a run under its sandbox's lock, clearing its credential and queueing the end of its login;
 * only from one of `from` when given, and never a run that has ended.
 */
export type EndRun = (
  runId: string,
  reason: SandboxEndReason,
  from?: readonly SandboxRunState[],
) => Promise<void>;

/** A run an `endIn` ended, to log once its transaction commits. */
export interface EndedRun {
  runId: string;
  reason: SandboxEndReason;
}

/** The one path every end takes, so revoking its login and closing its slot are never skipped. */
export interface RunEnding {
  /** Ends a run in a transaction of its own. */
  end: EndRun;
  /**
   * Ends a run in the caller's transaction, which already holds its sandbox's lock; the ended run,
   * or null when it had ended or was in none of `from`. The run's `migrations` are set with it.
   */
  endIn(
    tx: Tx,
    input: {
      runId: string;
      reason: SandboxEndReason;
      from?: readonly SandboxRunState[];
      migrations?: RunMigrations;
    },
  ): Promise<EndedRun | null>;
  /** Logs the runs ended in a transaction that has committed. */
  logEnded(ended: readonly (EndedRun | null)[]): void;
}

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
}): RunEnding {
  const ending: RunEnding = {
    async end(runId, reason, from) {
      const ended = await transact(async (tx) => {
        const runs = sandboxRepository(tx);
        const run = await runs.findRun(runId);
        if (!run) {
          throw new ApplicationError("NOT_FOUND", "This sandbox run doesn't exist.");
        }
        await runs.lock(run.sandboxId);
        return ending.endIn(tx, { runId, reason, from });
      });
      ending.logEnded([ended]);
    },

    async endIn(tx, { runId, reason, from, migrations }) {
      const runs = sandboxRepository(tx);
      const run = await runs.findRun(runId);
      if (
        !run ||
        (from && !from.includes(run.state)) ||
        !(await runs.endRun(runId, reason, clock(), migrations))
      ) {
        return null;
      }
      await jobs.send(tx, "sandboxes.endLogin", { sandboxId: run.sandboxId });
      tx.publish("sandboxes.run_ended", { runId, slot: run.slot });
      return { runId, reason };
    },

    logEnded(ended) {
      for (const run of ended) {
        if (run) logger.info(run, "Sandbox run ended");
      }
    },
  };
  return ending;
}
