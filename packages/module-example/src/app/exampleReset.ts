import type { Tx } from "@getbroccoli/sdk/db";
import type { Records } from "@getbroccoli/sdk/records";
import type { SecurityContext } from "@getbroccoli/sdk/security";

import { itemRepository, requestRepository, assetRepository } from "../db";

export function exampleReset(records: Records) {
  return {
    reset: async (ctx: SecurityContext, tx: Tx) => {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      const trusted = records.trusted(tx);
      const itemIds = await itemRepository(tx).ids();
      await trusted.deleteAttachments("acme.example.Item", itemIds);
      await trusted.deleteLabels("acme.example.Item", itemIds);
      await itemRepository(tx).deleteAll();
      await assetRepository(tx).deleteAll();
      await requestRepository(tx).deleteAll();
      await trusted.purgeHistory("acme.example.Item");
      await trusted.purgeHistory("acme.example.Asset");
      await trusted.purgeHistory("acme.example.Request");
    },
  };
}
