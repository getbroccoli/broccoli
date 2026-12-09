import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import type { CheckedManualProcess, CommittedOutcome, PlannedChange, ScreenRuns } from "../domain";
import type { ScreenRunStore, StoredChange } from "./screenRunStore";
import { refusedSaveDetail } from "./screenRunViews";

/** Saves screen runs' changes: stored first, then moved on in memory; and ends stored runs people left. */
export interface ScreenRunChanges {
  /**
   * Stores the planned change and its actions, then moves the run in memory, which ends when its
   * next page went to someone as a task; returns that task too. On a refusal nothing is stored, the
   * visit stays open, and the error is thrown.
   */
  save(
    ctx: SecurityContext,
    process: CheckedManualProcess,
    change: PlannedChange,
    given: { visit: number; result: string },
  ): Promise<{ committed: CommittedOutcome; nextTask: StoredChange["nextTask"] }>;
  /** Cancels the stored runs among these, as their people left them. */
  cancelLeft(ids: readonly string[]): Promise<void>;
  /**
   * Cancels the stored runs among these runs a person's newer one crowded out; on a failure, the
   * daily idle check cancels them instead, as the newer run is open already.
   */
  cancelCrowdedOut(ids: readonly string[]): Promise<void>;
  /**
   * Closes the owner's screen run, cancelling it first if stored; NOT_FOUND when it is gone, someone
   * else's or already closing. On a failure the run stays open and the close can be tried again.
   */
  close(owner: string, id: string): Promise<void>;
}

export function createScreenRunChanges({
  store,
  screenRuns,
  logger,
}: {
  store: ScreenRunStore;
  screenRuns: ScreenRuns;
  logger: Logger;
}): ScreenRunChanges {
  const cancelLeft = async (ids: readonly string[]) => {
    for (const id of await store.cancelLeftRuns(ids)) {
      logger.info(
        { screenRunId: id, outcome: "cancelled_because_person_left" },
        "Stored screen run ended",
      );
    }
  };
  return {
    cancelLeft,
    cancelCrowdedOut: (ids) =>
      cancelLeft(ids).catch(() =>
        logger.info({ screenRunIds: ids, outcome: "cancel_failed" }, "Screen run not cancelled"),
      ),
    close: async (owner, id) => {
      const held = screenRuns.holdForClose(owner, id);
      if (held === "not_found") {
        logger.info({ outcome: "screen_run_not_found" }, "Screen run not closed");
        throw new ApplicationError("NOT_FOUND", "There is no such screen run.");
      }
      if (held === "held") {
        // Dropped only once its stored run is cancelled, so a failed close can be tried again.
        await cancelLeft([id]).catch((error: unknown) => {
          screenRuns.releaseClose(id);
          logger.info({ screenRunId: id, outcome: "cancel_failed" }, "Screen run not closed");
          throw error;
        });
        screenRuns.close(owner, id);
      }
      logger.info({ screenRunId: id }, "Screen run closed");
    },
    save: async (ctx, process, change, { visit, result }) => {
      const { screenRunId } = change;
      let stored: StoredChange;
      try {
        stored = await store.storeChange(ctx, process, change);
      } catch (error) {
        screenRuns.release(change);
        const outcome = error instanceof ApplicationError ? error.code : "failed";
        logger.info(
          { screenRunId, visit, result, ...refusedSaveDetail(error, change.actions), outcome },
          "Screen run change not stored",
        );
        throw error;
      }
      logger.info(
        {
          screenRunId,
          visit,
          result,
          firstChange: !change.stored,
          actionSteps: change.actions.map(({ step }) => step.key),
          nextTaskId: stored.nextTask?.id,
        },
        "Screen run change stored",
      );
      const committed = screenRuns.commit(change, stored.created, stored.subjectRecordType);
      // Closed or dropped while saving: its cancel ran before the stored run was visible.
      if (committed.outcome === "screen_run_ended" && change.next && !stored.nextTask) {
        // The change is stored; a failed cancel leaves the run to the daily idle check.
        await cancelLeft([screenRunId]).catch((error: unknown) =>
          logger.error(
            { screenRunId, kind: error instanceof Error ? error.name : "unknown" },
            "Stored screen run not ended",
          ),
        );
      }
      return { committed, nextTask: stored.nextTask };
    },
  };
}
