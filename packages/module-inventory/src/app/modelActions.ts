import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

import { modelRepository } from "../db";
import { requireEvery } from "./access";
import { MODEL, MODEL_RECORD_TYPE } from "./names";

/** The model pages' actions, each run as the person who pressed the button. */
export function modelActions(records: Records, logger?: Logger) {
  return {
    "inventory.deleteModel": {
      params: z.strictObject({ modelId: z.uuid() }),
      run: async (ctx, tx, { modelId }) => {
        await requireEvery(ctx, MODEL, "delete");
        if (await modelRepository(tx).hasAssets(modelId)) {
          throw new ApplicationError(
            "CONFLICT",
            "This model has assets, so it can't be deleted. Move them to another model first.",
          );
        }
        await records.delete(ctx, tx, { recordType: MODEL_RECORD_TYPE, recordId: modelId });
        logger?.info({ modelId }, "Model deleted");
      },
    } satisfies PageActionRegistration<{ modelId: string }>,
  };
}
