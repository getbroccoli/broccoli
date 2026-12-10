import type { Tx } from "@getbroccoli/sdk/db";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { createFileStorageService } from "../../../core/files";
import { documentRepository } from "../db";

const files = createFileStorageService();

/** The documents a workspace reset clears before the people they are about go. */
export interface DocumentSetupService {
  /**
   * Deletes every document and its bytes: a document keeps its employee from being removed, so it
   * goes first, and its bytes would outlive it otherwise.
   */
  deleteAll: (ctx: SecurityContext, tx: Tx) => Promise<void>;
}

export function createDocumentSetupService(): DocumentSetupService {
  return {
    async deleteAll(ctx, tx) {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      await files.deleteFiles(tx, await documentRepository(tx).deleteAll());
    },
  };
}
