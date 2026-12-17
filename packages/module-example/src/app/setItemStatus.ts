import { z } from "zod";
import type { ProcessActionRegistration } from "@getbroccoli/sdk/processes";
import type { Records } from "@getbroccoli/sdk/records";

import { ITEM_STATUSES, itemRepository } from "../db";
import { lockReadableItem, requireItemWrite, saveItemField } from "./itemChanges";

export function setItemStatus(records: Records): ProcessActionRegistration<SetItemStatus> {
  return {
    params: z.object({ itemId: z.string(), status: z.enum(ITEM_STATUSES) }),
    run: async (_, tx, { params, author: caller, cause }) => {
      const author = records.securityForWrite(caller, tx);
      const item = await lockReadableItem(author, tx, params.itemId);
      // The Review step lets an assignee update the status of a shared item.
      if (item.shared !== "true") await requireItemWrite(author, item, ["status"]);
      if (item.status === params.status) return;
      await saveItemField(tx, records, author, {
        itemId: item.id,
        cause,
        changes: [{ field: "status", oldValue: item.status, newValue: params.status }],
        write: () => itemRepository(tx).setStatus(item.id, params.status),
      });
    },
  };
}

type SetItemStatus = { itemId: string; status: (typeof ITEM_STATUSES)[number] };
