import { z } from "zod";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

import { itemRepository } from "../db";
import { lockReadableItem, requireItemWrite, saveItemField } from "./itemChanges";
import { ITEM, itemRecordValue } from "./itemRecordType";

/** The smallest way to share an unshared item, with the item's registered property checked. */
export function itemPrivacyActions(records: Records) {
  return {
    "acme.example.shareItem": {
      params: z.strictObject({ itemId: z.uuid() }),
      run: async (caller, tx, { itemId }) => {
        const ctx = records.securityForWrite(caller, tx);
        const item = await lockReadableItem(ctx, tx, itemId);
        if (item.shared === "true") return;
        const subject = item.assigneeId ?? "public";
        await requireItemWrite(ctx, item, ["shared"]);
        await ctx.requireWrite(ITEM, [subject], ["shared"], {
          record: itemRecordValue({ assigneeId: item.assigneeId, shared: "true" }),
        });
        await saveItemField(tx, records, ctx, {
          itemId: item.id,
          cause: { kind: "EDITED_DIRECTLY" },
          changes: [{ field: "shared", oldValue: item.shared, newValue: "true" }],
          write: () => itemRepository(tx).markShared(item.id),
        });
      },
    } satisfies PageActionRegistration<{ itemId: string }>,
  };
}
