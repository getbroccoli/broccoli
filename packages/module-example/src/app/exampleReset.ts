import type { Tx } from "@broccoli/sdk/db";
import type { Records } from "@broccoli/sdk/records";
import type { SecurityContext } from "@broccoli/sdk/security";

import { itemRepository, requestRepository, assetRepository } from "../db";

export function exampleReset(records: Records) {
  return {
    reset: async (ctx: SecurityContext, tx: Tx) => {
      ctx.requireSetupAccess("MANAGE_WORKSPACE");
      await records
        .trusted(tx)
        .deleteAttachments("acme.example.Item", await itemRepository(tx).ids());
      await itemRepository(tx).deleteAll();
      await assetRepository(tx).deleteAll();
      await requestRepository(tx).deleteAll();
      await records.trusted(tx).purgeHistory("acme.example.Item");
      await records.trusted(tx).purgeHistory("acme.example.Asset");
      await records.trusted(tx).purgeHistory("acme.example.Request");
    },
  };
}
