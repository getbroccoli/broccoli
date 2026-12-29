import type { Tx } from "@getbroccoli/sdk/db";
import type { ResetPart } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { assetRepository, holdingRepository, modelRepository, setupRepository } from "../db";
import { ASSET_RECORD_TYPE, HOLDING_RECORD_TYPE, MODEL_RECORD_TYPE } from "./names";

/** Clears inventory on Exit demo and workspace reset. Categories stay: they are seeded, and settings owns them. */
export function inventoryReset(records: Records): ResetPart {
  return {
    async reset(ctx, tx) {
      await clearInventory(records, ctx, tx);
    },
  };
}

async function clearInventory(records: Records, ctx: SecurityContext, tx: Tx): Promise<void> {
  ctx.requireSetupAccess("MANAGE_WORKSPACE");
  const trusted = records.trusted(tx);
  const assetIds = await assetRepository(tx).ids();
  const modelIds = await modelRepository(tx).ids();
  await trusted.deleteAttachments(ASSET_RECORD_TYPE, assetIds);
  await trusted.deleteAttachments(MODEL_RECORD_TYPE, modelIds);
  await trusted.deleteLabels(ASSET_RECORD_TYPE, assetIds);
  await holdingRepository(tx).deleteAll();
  await assetRepository(tx).deleteAll();
  await modelRepository(tx).deleteAll();
  await assetRepository(tx).resetTagCounter();
  await setupRepository(tx).clear();
  await trusted.purgeHistory(ASSET_RECORD_TYPE);
  await trusted.purgeHistory(MODEL_RECORD_TYPE);
  await trusted.purgeHistory(HOLDING_RECORD_TYPE);
}
