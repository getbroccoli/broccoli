import { ApplicationError, parseUuid } from "@getbroccoli/sdk";
import type { Tx, Orm } from "@getbroccoli/sdk/db";
import type { PageActionRegistration } from "@getbroccoli/sdk/module";
import type { Records } from "@getbroccoli/sdk/records";
import type {
  NotificationEmailTemplate,
  Notifications,
  NotifyOutcome,
} from "@getbroccoli/sdk/notifications";
import type { SecurityContext } from "@getbroccoli/sdk/security";
import { z } from "zod";

import { itemRepository } from "../db";
import { lockReadableItem, requireItemUpdateGrant } from "./itemChanges";

const PARAMS = z.strictObject({ itemId: z.uuid() });

/** Emails an item's assignee from the item page. The item itself does not change. */
export function emailAssignee(records: Records, notifications?: Notifications) {
  return {
    "acme.example.emailAssignee": {
      params: PARAMS,
      async run(ctx, tx, { itemId }) {
        requireItemUpdateGrant(ctx);
        const author = records.securityForWrite(ctx, tx);
        await lockReadableItem(author, tx, itemId);
        const outcome = await notifyAssignee(notifications, author, tx, itemId);
        if (outcome === "no_recipient_for_step") {
          throw new ApplicationError("CONFLICT", "This item has nobody to email.");
        }
        if (outcome === "recipient_made_the_change") {
          throw new ApplicationError("CONFLICT", "You can't email yourself about this item.");
        }
        return { message: "Email sent" };
      },
    } satisfies PageActionRegistration<z.infer<typeof PARAMS>>,
  };
}

async function notifyAssignee(
  notifications: Notifications | undefined,
  ctx: SecurityContext,
  tx: Tx,
  itemId: string,
): Promise<NotifyOutcome> {
  if (!notifications) throw new Error("This module has no notifications handle.");
  return notifications.forPageAction(ctx, tx).notify({
    recipient: { kind: "record_employee", field: "assignee" },
    emailTemplateKey: "acme.example.item_assigned",
    record: { recordType: "acme.example.Item", recordId: itemId },
    key: `acme.example.emailAssignee:${itemId}:${crypto.randomUUID()}`,
  });
}

/** Emails the assignee that the item is theirs. `readValues` is null once the item is gone. */
export function itemAssignedEmail(orm: Orm): NotificationEmailTemplate<{ reference: string }> {
  const items = itemRepository(orm);
  return {
    recordType: "acme.example.Item",
    async readValues(_recipient, recordId) {
      const id = parseUuid(recordId);
      const [item] = id ? await items.findByIds([id]) : [];
      if (!item) return null;
      return { values: { reference: item.reference }, senderName: null };
    },
    render: ({ reference }) => ({
      subject: `You are assigned ${reference}`,
      blocks: [{ type: "paragraph", text: `${reference} is assigned to you.` }],
      action: {
        label: "Open the item",
        path: `/items/${encodeURIComponent(reference)}`,
        hint: "See the item.",
      },
      reason: "you are assigned this item",
    }),
  };
}
