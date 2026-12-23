import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type { Records } from "@getbroccoli/sdk/records";

import { retryOnDeadlock } from "../../db";

type SaveField = Records["saveField"];

/** Saves one plain field of a record in a transaction of its own. */
export type CommitFieldSave = (
  ctx: Parameters<SaveField>[0],
  change: Parameters<SaveField>[2],
) => Promise<void>;

export function createCommitFieldSave({
  saveField,
  transact,
  logger,
}: {
  saveField: SaveField;
  transact: Transact;
  logger: Logger;
}): CommitFieldSave {
  return (ctx, change) =>
    // A save locks its record before the processes its event moves; a task answer the reverse.
    retryOnDeadlock(
      () => transact((tx) => saveField(ctx, tx, change)),
      () =>
        logger.info(
          { recordType: change.recordType, recordId: change.recordId, outcome: "deadlock" },
          "Record field save tried again",
        ),
    );
}
