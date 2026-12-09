import { z } from "zod";
import type { ProcessActionRegistration } from "@getbroccoli/sdk/processes";
import type { Records } from "@getbroccoli/sdk/records";

import { ITEM_STATUSES, itemRepository } from "../db";
import { ITEM, lockItem, saveItemField } from "./itemChanges";

export function setItemStatus(records: Records): ProcessActionRegistration<SetItemStatus> {
  return {
    params: z.object({ itemId: z.string(), status: z.enum(ITEM_STATUSES) }),
    run: async (_, tx, { params, author, cause }) => {
      // Postgres checks the scope again on the item a waited-for change left, which may be out of it.
      const item = await lockItem(tx, params.itemId, await author.recordScope(ITEM, "read"));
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
