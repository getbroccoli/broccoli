import { z } from "zod";
import type { Logger } from "@getbroccoli/sdk";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

import { modelRepository, setupRepository } from "../db";
import { COMMON_MODELS } from "../domain";
import { requireEvery } from "./access";
import { MODEL, MODEL_RECORD_TYPE } from "./names";

const COMMON_NAMES: ReadonlySet<string> = new Set(COMMON_MODELS.map(({ name }) => name));

/** Setup's actions: adding common models and finishing without any, each once or again later. */
export function setupActions(records: Records, logger?: Logger) {
  return {
    "inventory.addCommonModels": {
      params: z.strictObject({
        names: z.array(z.string().refine((name) => COMMON_NAMES.has(name))).min(1),
      }),
      run: async (ctx, tx, { names }) => {
        await requireEvery(ctx, MODEL, "create");
        const picked = COMMON_MODELS.filter(({ name }) => names.includes(name));
        const taken = await modelRepository(tx).takenNames(names);
        const missing = picked.filter(({ name }) => !taken.has(name.toLowerCase()));
        for (const model of missing) {
          await records.create(ctx, tx, { recordType: MODEL_RECORD_TYPE, values: { ...model } });
        }
        await setupRepository(tx).finish();
        logger?.info({ added: missing.length, leftOut: taken.size }, "Common models added");
        return { added: missing.length };
      },
    } satisfies PageActionRegistration<{ names: string[] }>,
    "inventory.finishSetup": {
      params: z.strictObject({}),
      run: async (ctx, tx) => {
        await requireEvery(ctx, MODEL, "create");
        await setupRepository(tx).finish();
        logger?.info("Inventory setup finished");
      },
    } satisfies PageActionRegistration<Record<string, never>>,
  };
}
