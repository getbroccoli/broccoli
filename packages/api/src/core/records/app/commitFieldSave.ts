import type { Logger } from "@getbroccoli/sdk";
import type { Transact } from "@getbroccoli/sdk/db";
import type { Records, RecordTypeRegistry } from "@getbroccoli/sdk/records";

import { retryOnDeadlock } from "../../db";
import { formulaFieldRefusal } from "./withFormulaFields";

/** Saves one plain field of a record in a transaction of its own; refuses a formula field. */
export type CommitFieldSave = (
  ctx: Parameters<SaveField>[0],
  change: Parameters<SaveField>[2],
) => Promise<void>;

type SaveField = Records["saveField"];

export function createCommitFieldSave({
  registry,
  saveField,
  transact,
  logger,
}: {
  registry: RecordTypeRegistry;
  saveField: SaveField;
  transact: Transact;
  logger: Logger;
}): CommitFieldSave {
  return async (ctx, change) => {
    const { recordType, recordId, field } = change;
    const refusal = formulaFieldRefusal(registry, recordType, field);
    if (refusal) {
      logger.info(
        { recordType, recordId, field, outcome: "refused" },
        "Formula field save refused",
      );
      throw refusal;
    }
    // A save locks its record before the processes its event moves; a task answer the reverse.
    await retryOnDeadlock(
      () => transact((tx) => saveField(ctx, tx, change)),
      () =>
        logger.info({ recordType, recordId, outcome: "deadlock" }, "Record field save tried again"),
    );
  };
}
