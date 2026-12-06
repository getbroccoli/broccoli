import { z } from "zod";
import { ApplicationError, parseUuid } from "@broccoli/sdk";
import type { ProcessActionRegistration } from "@broccoli/sdk/processes";
import type { Records } from "@broccoli/sdk/records";

import { ITEM_STATUSES, itemRepository } from "../db";

export function setItemStatus(records: Records): ProcessActionRegistration<SetItemStatus> {
  return {
    params: z.object({ itemId: z.string(), status: z.enum(ITEM_STATUSES) }),
    run: async (_, tx, { params, author, cause }) => {
      const itemId = parseUuid(params.itemId);
      const scope = await author.recordScope("acme.example.item", "read");
      // Postgres checks the scope again on the item a waited-for change left, which may be out of it.
      const [item] = itemId ? await itemRepository(tx).lockByIds([itemId], scope) : [];
      // The same refusal for an item the author cannot read as for one that does not exist.
      if (!item) throw new ApplicationError("NOT_FOUND", "There is no such item.");
      if (item.status === params.status) return;
      await itemRepository(tx).setStatus(item.id, params.status);
      await records.trusted(tx).appendHistory(author, {
        recordType: "acme.example.Item",
        operation: "UPDATED",
        cause,
        records: [
          {
            recordId: item.id,
            changes: [{ field: "status", oldValue: item.status, newValue: params.status }],
          },
        ],
      });
      tx.publish("acme.example.item_updated", { itemId: item.id, fields: ["status"] });
    },
  };
}

type SetItemStatus = { itemId: string; status: (typeof ITEM_STATUSES)[number] };
