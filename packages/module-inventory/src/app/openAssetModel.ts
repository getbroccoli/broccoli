import { ApplicationError, type Logger } from "@getbroccoli/sdk";
import { z } from "zod";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

import { ASSET_RECORD_TYPE } from "./names";

const PARAMS = z.strictObject({ assetId: z.uuid() });

/** The model of an asset the caller may read, so their page can open its manuals. */
export function openAssetModel(
  records: Records,
  logger?: Logger,
): PageActionRegistration<{ assetId: string }> {
  return {
    params: PARAMS,
    run: async (ctx, _tx, { assetId }) => {
      const model = (await records.read(ctx, ASSET_RECORD_TYPE, [assetId])).get(assetId)?.values
        .model;
      if (typeof model !== "string") {
        throw new ApplicationError("NOT_FOUND", "There is no such asset.");
      }
      logger?.info({ assetId, modelId: model }, "Asset model opened");
      return { model };
    },
  };
}
