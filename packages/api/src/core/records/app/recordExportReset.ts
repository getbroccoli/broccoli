import type { ResetPart } from "@getbroccoli/sdk/module";

import { recordExportRepository } from "../db";

/** Forgets the past exports, whose records go with the workspace. */
export const recordExportReset: ResetPart = {
  async reset(ctx, tx) {
    ctx.requireSetupAccess("MANAGE_WORKSPACE");
    await recordExportRepository(tx).deleteAll();
  },
};
