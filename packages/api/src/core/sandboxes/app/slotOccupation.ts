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
   * it when the caller may stop that run. Locks the running sandbox and `restarting` in id order
   * first, and refuses when `restarting` is running, unless `rebase` names that run in `replaceRunId`.
   */
  occupy<T>(
    ctx: SecurityContext,
    slot: { slot: SandboxSlot; replaceRunId?: string; restarting?: string; rebase?: boolean },
    insert: (tx: Tx, previous: StoredSandboxRun | undefined, liveCopyOn: boolean) => Promise<T>,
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
      if (seen && !replaceRunId && seen.sandboxId !== restarting) {
        throw new SandboxSlotBusy(slot, (await access.mayStop(orm, ctx, seen)) ? seen.id : null);
      }
      const { replaced, inserted } = await occupation.inserting(slot, () =>
        transact(async (tx) => {
          const runs = sandboxRepository(tx);
          // Before any sandbox lock: turning live copy off takes this row first.
          const liveCopyOn = await runs.readLiveCopy({ lock: "share" });
          const locked = await runs.lockInOrder([
            ...new Set([seen?.sandboxId, restarting].filter((id) => id !== undefined)),
          ]);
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
          const replaced = replaceRunId ? await replaceIn(tx, ctx, slot, replaceRunId) : null;
          return { replaced, inserted: await insert(tx, previous, liveCopyOn) };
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

  /** Ends the slot's run when it is still `replaceRunId` and the caller may stop it. */
  async function replaceIn(
    tx: Tx,
    ctx: SecurityContext,
    slot: SandboxSlot,
    replaceRunId: string,
  ): Promise<EndedRun | null> {
    const current = await sandboxRepository(tx).findSlotRun(slot);
    const stoppable = current !== null && (await access.mayStop(tx, ctx, current));
    if (!current || current.id !== replaceRunId || !stoppable) {
      throw new SandboxSlotBusy(slot, stoppable ? current.id : null);
    }
    return ending.endIn(tx, { runId: current.id, reason: "SLOT_TAKEN" });
  }

  return occupation;
}
