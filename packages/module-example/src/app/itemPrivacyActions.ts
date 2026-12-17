import { z } from "zod";
import { ApplicationError } from "@getbroccoli/sdk";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";

import { itemRepository } from "../db";
import { lockReadableItem, requireItemWrite, saveItemField } from "./itemChanges";
import { ITEM, ITEM_RECORD_TYPE, itemRecordValue } from "./itemRecordType";

/** The smallest way to create an unshared item and share it, with the item's registered property checked. */
export function itemPrivacyActions(records: Records) {
  return {
    "acme.example.createItem": {
      params: z.strictObject({ reference: z.string().trim().min(1).max(40) }),
      run: async (ctx, tx, { reference }) => {
        const assigneeId = ctx.user?.employeeId;
        if (!assigneeId) throw new ApplicationError("FORBIDDEN", "You are not allowed to do this.");
        await records.requireCreate(
          ctx,
          ITEM,
          assigneeId,
          itemRecordValue({ assigneeId, shared: "false" }),
        );
        const item = await itemRepository(tx).insert({
          reference,
          assigneeId,
          status: "planned",
          shared: "false",
        });
        await records.trusted(tx).appendHistory(ctx, {
          recordType: ITEM_RECORD_TYPE,
          operation: "CREATED",
          cause: { kind: "EDITED_DIRECTLY" },
          records: [{ recordId: item.id, changes: [] }],
        });
        return { id: item.id, reference: item.reference };
      },
    } satisfies PageActionRegistration<{ reference: string }>,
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
