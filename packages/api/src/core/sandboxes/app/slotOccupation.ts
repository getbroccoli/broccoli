import { isUniqueViolation, type Orm, type Transact, type Tx } from "@broccoli/sdk/db";
import type { SecurityContext } from "@broccoli/sdk/security";

import { ONE_LIVE_RUN_PER_SLOT, sandboxRepository } from "../db";
import { type SandboxSlot, SandboxSlotBusy } from "../domain";
import type { SandboxAccess } from "./sandboxAccess";
import type { EndedRun, RunEnding } from "./sandboxRunEnding";

/** Taking a slot for a new run: free, or by replacing exactly the run the caller confirmed. */
export interface SlotOccupation {
  /**
   * Runs `insert` in one transaction with the slot free, or with exactly `replaceRunId` ended for
   * it when the caller may stop that run. Locks the running sandbox and `alsoLock` in id order first.
   */
  occupy(
    ctx: SecurityContext,
    slot: { slot: SandboxSlot; replaceRunId?: string; alsoLock?: string },
    insert: (tx: Tx) => Promise<void>,
  ): Promise<void>;
  /** Maps losing the slot to another start, after any check, to the busy refusal. */
  inserting<T>(work: () => Promise<T>): Promise<T>;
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
    async occupy(ctx, { slot, replaceRunId, alsoLock }, insert) {
      const seen = await sandboxRepository(orm).findSlotRun(slot);
      if (seen && !replaceRunId && seen.sandboxId !== alsoLock) {
        throw new SandboxSlotBusy((await access.mayStop(orm, ctx, seen)) ? seen.id : null);
      }
      const ended = await occupation.inserting(() =>
        transact(async (tx) => {
          const runs = sandboxRepository(tx);
          await runs.lockInOrder([
            ...new Set([seen?.sandboxId, alsoLock].filter((id) => id !== undefined)),
          ]);
          const replaced = replaceRunId ? await replaceIn(tx, ctx, slot, replaceRunId) : null;
          await insert(tx);
          return replaced;
        }),
      );
      ending.logEnded([ended]);
    },

    async inserting(work) {
      try {
        return await work();
      } catch (error) {
        if (isUniqueViolation(error, ONE_LIVE_RUN_PER_SLOT)) throw new SandboxSlotBusy(null);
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
      throw new SandboxSlotBusy(stoppable ? current.id : null);
    }
    return ending.endIn(tx, { runId: current.id, reason: "SLOT_TAKEN" });
  }

  return occupation;
}
