import { ApplicationError, type Logger } from "@broccoli/sdk";
import type { SecurityContext } from "@broccoli/sdk/security";

import type { CheckedManualProcess, CommittedOutcome, PlannedChange, ScreenRuns } from "../domain";
import type { ScreenRunStore } from "./screenRunStore";

/** Saves screen runs' changes: stored first, then moved on in memory; and ends stored runs people left. */
export interface ScreenRunChanges {
  /**
   * Stores the planned change and its actions, then moves the run in memory. On a refusal nothing
   * is stored, the visit stays open, and the error is thrown.
   */
  save(
    ctx: SecurityContext,
    process: CheckedManualProcess,
    change: PlannedChange,
    given: { visit: number; result: string },
  ): Promise<CommittedOutcome>;
  /** Cancels the stored runs among these, as their people left them. */
  cancelLeft(ids: readonly string[]): Promise<void>;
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
    save: async (ctx, process, change, { visit, result }) => {
      const { screenRunId } = change;
      let created: Map<number, string>;
      try {
        created = await store.storeChange(ctx, process, change);
      } catch (error) {
        screenRuns.release(change);
        const outcome = error instanceof ApplicationError ? error.code : "failed";
        logger.info({ screenRunId, visit, result, outcome }, "Screen run change not stored");
        throw error;
      }
      logger.info(
        {
          screenRunId,
          visit,
          result,
          firstChange: !change.stored,
          actionSteps: change.actions.map(({ step }) => step.key),
        },
        "Screen run change stored",
      );
      const committed = screenRuns.commit(change, created);
      // Closed or dropped while saving: its cancel ran before the stored run was visible.
      if (committed.outcome === "screen_run_ended" && change.next) {
        // The change is stored; a failed cancel leaves the run to the daily idle check.
        await cancelLeft([screenRunId]).catch((error: unknown) =>
          logger.error(
            { screenRunId, kind: error instanceof Error ? error.name : "unknown" },
            "Stored screen run not ended",
          ),
        );
      }
      return committed;
    },
  };
}
