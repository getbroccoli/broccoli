import { ApplicationError } from "@getbroccoli/sdk";
import { isUniqueViolation, type Orm, type Transact, type Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { ONE_LIVE_RUN_PER_SLOT, sandboxRepository, type StoredSandboxRun } from "../db";
import { SANDBOX_NOT_FOUND, type SandboxSlot, SandboxSlotBusy } from "../domain";
import type { SandboxAccess } from "./sandboxAccess";
import type { EndedRun, RunEnding } from "./sandboxRunEnding";

/** Taking a slot for a new run: free, or by replacing exactly the run the caller confirmed. */
export interface SlotOccupation {
  /**
   * Runs `insert` in one transaction, after reading whether live copy is on, with the slot free, or with exactly `replaceRunId` ended for
   * it when the caller may stop that run, or with a run that failed without ending ended for it
   * when the caller may stop that one. Locks the running sandbox and `restarting` in id order
   * first, and refuses when `restarting` is running, unless `rebase` names that run in `replaceRunId`.
   */
  occupy<T>(
    ctx: SecurityContext,
    slot: { slot: SandboxSlot; replaceRunId?: string; restarting?: string; rebase?: boolean },
    insert: (tx: Tx, previous: StoredSandboxRun | undefined) => Promise<T>,
  ): Promise<T>;
  /** Maps losing the slot to another start, after any check, to the busy refusal. */
  inserting<T>(slot: SandboxSlot, work: () => Promise<T>): Promise<T>;
}

export function createSlotOccupation({
  orm,
  transact,
  ending,
  access,
}: {
  orm: Orm;
  transact: Transact;
  ending: RunEnding;
  access: SandboxAccess;
}): SlotOccupation {
  const occupation: SlotOccupation = {
    async occupy(ctx, { slot, replaceRunId, restarting, rebase }, insert) {
      const seen = await sandboxRepository(orm).findSlotRun(slot);
      // The slot's run is the caller's own when it is the sandbox being restarted, whose run the
      // transaction below reads: a running one keeps the restart's conflict.
      const own = Boolean(seen && seen.sandboxId === restarting);
      const holds = Boolean(seen && !replaceRunId && !own);
      const failed = seen?.state === "FAILED";
      // A run that failed without ending holds no work: the caller may take the slot from it, as
      // it may take the run it names, and the transaction below ends it.
      const stoppable =
        seen && !replaceRunId && (holds || failed) ? await access.mayStop(orm, ctx, seen) : false;
      const takingFailed = stoppable && failed;
      if (holds && !takingFailed) {
        throw new SandboxSlotBusy(slot, stoppable ? seen!.id : null);
      }
      const { replaced, inserted } = await occupation.inserting(slot, () =>
        transact(async (tx) => {
          const runs = sandboxRepository(tx);
          const locked = await runs.lockInOrder([
            ...new Set([seen?.sandboxId, restarting].filter((id) => id !== undefined)),
          ]);
          const takenOver = takingFailed
            ? await takeSlotRun(tx, ctx, slot, ({ state }) => state === "FAILED")
            : null;
          let previous: StoredSandboxRun | undefined;
          if (restarting) {
            const sandbox = locked.find(({ id }) => id === restarting);
            if (!sandbox) throw new ApplicationError("NOT_FOUND", SANDBOX_NOT_FOUND);
            [previous] = await runs.findCurrentRuns([restarting]);
            if (previous?.endedAt === null && !(rebase && previous.id === replaceRunId)) {
              throw new ApplicationError(
                "CONFLICT",
                "This sandbox is already running; use sandbox_update.",
              );
            }
          }
          const replaced = replaceRunId ? await takeNamedRun(tx, ctx, slot, replaceRunId) : null;
          return { replaced: replaced ?? takenOver, inserted: await insert(tx, previous) };
        }),
      );
      ending.logEnded([replaced]);
      return inserted;
    },

    async inserting(slot, work) {
      try {
        return await work();
      } catch (error) {
        if (isUniqueViolation(error, ONE_LIVE_RUN_PER_SLOT)) throw new SandboxSlotBusy(slot, null);
        throw error;
      }
    },
  };

  /** Ends the run the caller confirmed, refusing when the slot no longer holds it. */
  async function takeNamedRun(
    tx: Tx,
    ctx: SecurityContext,
    slot: SandboxSlot,
    runId: string,
  ): Promise<EndedRun> {
    const ended = await takeSlotRun(tx, ctx, slot, ({ id }) => id === runId);
    if (!ended) throw new SandboxSlotBusy(slot, null);
    return ended;
  }

  /**
   * Ends the slot's run when it is one the caller may take and `isTaken` matches it, refusal
   * included for any other; null when the slot holds no run any more.
   */
  async function takeSlotRun(
    tx: Tx,
    ctx: SecurityContext,
    slot: SandboxSlot,
    isTaken: (run: StoredSandboxRun) => boolean,
  ): Promise<EndedRun | null> {
    const current = await sandboxRepository(tx).findSlotRun(slot);
    if (!current) return null;
    const stoppable = await access.mayStop(tx, ctx, current);
    if (!isTaken(current) || !stoppable) {
      throw new SandboxSlotBusy(slot, stoppable ? current.id : null);
    }
    return ending.endIn(tx, { runId: current.id, reason: "SLOT_TAKEN" });
  }

  return occupation;
}
