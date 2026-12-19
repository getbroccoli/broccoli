import { z } from "zod";
import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { isForeignKeyViolation } from "@getbroccoli/sdk/db";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

import { modelRepository } from "../db";
import { requireEvery } from "./access";
import { MODEL, MODEL_RECORD_TYPE } from "./names";

const ADD_MODEL_PARAMS = z.strictObject({
  name: z.string().trim().min(1, "Name can't be empty.").max(200),
  manufacturer: z.string().trim().max(200).nullish(),
  category: z.uuid("Choose a category."),
  supportContact: z.string().trim().max(500).nullish(),
});
type AddModelParams = z.infer<typeof ADD_MODEL_PARAMS>;

/** The model pages' actions, each run as the person who pressed the button. */
export function modelActions(records: Records, logger?: Logger) {
  return {
    "inventory.addModel": {
      params: ADD_MODEL_PARAMS,
      run: async (ctx, tx, { name, manufacturer, category, supportContact }) => {
        await requireEvery(ctx, MODEL, "create");
        const model = await modelRepository(tx)
          .insert({
            name,
            manufacturer: manufacturer || null,
            categoryId: category,
            supportContact: supportContact || null,
          })
          .catch((error: unknown) => {
            if (!isForeignKeyViolation(error)) throw error;
            throw new ApplicationError("INVALID_INPUT", "Choose a category.", [
              { field: "category", code: "invalid" },
            ]);
          });
        await records.trusted(tx).appendHistory(ctx, {
          recordType: MODEL_RECORD_TYPE,
          operation: "CREATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [{ recordId: model.id, changes: [] }],
        });
        logger?.info({ modelId: model.id }, "Model added");
        return { id: model.id };
      },
    } satisfies PageActionRegistration<AddModelParams>,
    "inventory.deleteModel": {
      params: z.strictObject({ modelId: z.uuid() }),
      run: async (ctx, tx, { modelId }) => {
        await requireEvery(ctx, MODEL, "delete");
        if (await modelRepository(tx).hasAssets(modelId)) {
          throw new ApplicationError("CONFLICT", "A model with assets can't be deleted.");
        }
        await records.delete(ctx, tx, { recordType: MODEL_RECORD_TYPE, recordId: modelId });
        logger?.info({ modelId }, "Model deleted");
      },
    } satisfies PageActionRegistration<{ modelId: string }>,
  };
}
