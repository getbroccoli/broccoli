import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type {
  Records,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { deleteRecordRow, lockRecordRow } from "../db";
import type { RecordAttachmentService } from "./recordAttachmentService";
import { createRecordHistoryService } from "./recordHistoryService";
import { recordSourceOf } from "./recordSourceOf";

/** Deletes a record, its attachments and label links in the caller's transaction, keeping history. */
export function createRecordDeleteService({
  recordTypes,
  deleteAttachments,
  deleteLabels,
  logger,
}: {
  recordTypes: () => RecordTypeRegistry;
  deleteAttachments: RecordAttachmentService["deleteForRecords"];
  deleteLabels: (tx: Tx, recordType: RecordType, recordIds: readonly string[]) => Promise<void>;
  logger: Logger;
}): Records["delete"] {
  const history = createRecordHistoryService();
  return async (ctx, tx, target) => {
    const { recordType } = target;
    let identifiers: { recordType?: string; recordId?: string } = {};
    try {
      requireAgentWriteScope(ctx);
      const { registration, storage, id, label } = recordSourceOf(recordTypes(), target);
      if (registration) identifiers = { recordType, recordId: id ?? undefined };
      if (!registration || !storage) {
        throw new ApplicationError("INVALID_INPUT", `${label} has no record storage.`);
      }
      if (!id || !(await lockRecordRow(tx, storage, id, {}))) throw cannotDelete(label);
      await requireDeletable(ctx, registration, id, label);
      if (!(await deleteRecordRow(tx, storage, id))) throw cannotDelete(label);
      await history.append(ctx, tx, {
        recordType,
        operation: "DELETED",
        checkedDelete: true,
        cause: { kind: "EDITED_DIRECTLY" },
        records: [{ recordId: id, changes: [] }],
      });
      await deleteAttachments(tx, recordType, [id]);
      await deleteLabels(tx, recordType, [id]);
    } catch (error) {
      const code = error instanceof ApplicationError ? error.code.toLowerCase() : "unexpected";
      if (code === "forbidden" || code === "invalid_input") {
        logger.info({ ...identifiers, outcome: "refused", code }, "Record delete refused");
      } else {
        logger.error({ ...identifiers, outcome: "failed", code }, "Record delete failed");
      }
      throw error;
    }
  };
}

async function requireDeletable(
  ctx: SecurityContext,
  registration: RecordTypeRegistration,
  id: string,
  label: string,
): Promise<void> {
  if ("readableIds" in registration) {
    const deletable = await registration.deletableIds?.(ctx, [id]);
    if (!deletable?.has(id)) throw cannotDelete(label);
    return;
  }
  const subject = (await registration.subjectsOf([id])).get(id);
  if (!subject) throw cannotDelete(label);
  try {
    await ctx.requireInScope(registration.permissions.object, "delete", subject);
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") throw cannotDelete(label);
    throw error;
  }
}

function cannotDelete(label: string): ApplicationError {
  return new ApplicationError("FORBIDDEN", `You can't delete this ${label.toLowerCase()}.`);
}
