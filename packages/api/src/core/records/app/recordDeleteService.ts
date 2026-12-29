import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { Tx } from "@getbroccoli/sdk/db";
import type {
  Records,
  RecordType,
  RecordTypeRegistration,
  RecordTypeRegistry,
} from "@getbroccoli/sdk/records";
import { requireAgentWriteScope, type SecurityContext } from "@getbroccoli/sdk/security";

import { deleteRecordRow, lockRecordRow, recordColourRepository } from "../db";
import { recordFacts } from "../domain";
import type { RecordAttachmentService } from "./recordAttachmentService";
import { createRecordHistoryService } from "./recordHistoryService";
import { recordSourceOf } from "./recordSourceOf";

/** Deletes a record, its attachments, label links and colour in the caller's transaction, keeping history. */
export function createRecordDeleteService({
  recordTypes,
  deleteAttachments,
  deleteLabels,
  logger,
  securityForWrite,
}: {
  recordTypes: () => RecordTypeRegistry;
  deleteAttachments: RecordAttachmentService["deleteForRecords"];
  deleteLabels: (tx: Tx, recordType: RecordType, recordIds: readonly string[]) => Promise<void>;
  logger: Logger;
  securityForWrite: Records["securityForWrite"];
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
      const facts = await requireDeletable(securityForWrite(ctx, tx), tx, registration, id, label);
      if (!(await deleteRecordRow(tx, storage, id))) throw cannotDelete(label);
      await history.append(ctx, tx, {
        recordType,
        operation: "DELETED",
        checkedDelete: true,
        ...(facts?.record && {
          deletedRecordAccess: { subject: facts.subject, record: facts.record },
        }),
        cause: { kind: "EDITED_DIRECTLY" },
        records: [{ recordId: id, changes: [] }],
      });
      await deleteAttachments(tx, recordType, [id]);
      await deleteLabels(tx, recordType, [id]);
      await recordColourRepository(tx).delete(recordType, id);
    } catch (error) {
      logDeleteRefusal(logger, identifiers, error);
      throw error;
    }
  };
}

function logDeleteRefusal(
  logger: Logger,
  identifiers: { recordType?: string; recordId?: string },
  error: unknown,
): void {
  const code = error instanceof ApplicationError ? error.code.toLowerCase() : "unexpected";
  if (code === "forbidden" || code === "invalid_input") {
    logger.info({ ...identifiers, outcome: "refused", code }, "Record delete refused");
  } else {
    logger.error({ ...identifiers, outcome: "failed", code }, "Record delete failed");
  }
}

async function requireDeletable(
  ctx: SecurityContext,
  tx: Tx,
  registration: RecordTypeRegistration,
  id: string,
  label: string,
) {
  if ("readableIds" in registration) {
    const deletable = await registration.deletableIds?.(ctx, [id]);
    if (!deletable?.has(id)) throw cannotDelete(label);
    return;
  }
  const facts = await recordFacts(registration, id, tx);
  if (!facts) throw cannotDelete(label);
  try {
    await ctx.requireInScope(
      registration.permissions.object,
      "delete",
      facts.subject,
      facts.record,
    );
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "FORBIDDEN") throw cannotDelete(label);
    throw error;
  }
  return facts;
}

function cannotDelete(label: string): ApplicationError {
  return new ApplicationError("FORBIDDEN", `You can't delete this ${label.toLowerCase()}.`);
}
