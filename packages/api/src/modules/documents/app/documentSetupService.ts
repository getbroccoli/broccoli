import type { Tx } from "@getbroccoli/sdk/db";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createFileStorageService } from "../../../core/files";
import { createRecordHistoryService } from "../../../core/records";
import { documentFolderRepository, documentRepository } from "../db";
import { DOCUMENT_RECORD_TYPE } from "./documentRecordType";

const files = createFileStorageService();
const recordHistory = createRecordHistoryService();

/** The documents and folders a workspace reset clears before the people they are about go. */
export interface DocumentSetupService {
  /** Deletes every document with its bytes and labels, and every folder; a document would keep its employee. */
  deleteAll: (ctx: SecurityContext, tx: Tx) => Promise<void>;
}

export function createDocumentSetupService({
  records,
}: {
  records: Pick<Records, "trusted">;
}): DocumentSetupService {
  return {
    async deleteAll(ctx, tx) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      const deleted = await documentRepository(tx).deleteAll();
      await files.deleteFiles(
        tx,
        deleted.map(({ fileId }) => fileId),
      );
      await records.trusted(tx).deleteLabels(
        DOCUMENT_RECORD_TYPE,
        deleted.map(({ id }) => id),
      );
      await documentFolderRepository(tx).deleteAll();
      // After the rows go, so a line a concurrent update appends does not outlive them.
      await recordHistory.purge(tx, DOCUMENT_RECORD_TYPE);
    },
  };
}
