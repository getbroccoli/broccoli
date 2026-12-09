import { parseUuid } from "@getbroccoli/sdk";
import { type CalendarDate, parseCalendarDate } from "@getbroccoli/sdk/dates";
import type { Orm } from "@getbroccoli/sdk/db";
import type { Employees } from "@getbroccoli/sdk/employees";
import type { NotificationEmailTemplate } from "@getbroccoli/sdk/notifications";

import { itemRepository } from "../db";

/** What the email to an item's coordinator says about the problem the assignee reported. */
export interface ItemProblemValues {
  assigneeName: string;
  reference: string;
  date: CalendarDate | null;
}

/** Emails an item's coordinator when its assignee reports a problem on the review task. */
export function itemProblemEmail(
  orm: Orm,
  employees: Employees,
): NotificationEmailTemplate<ItemProblemValues> {
  const items = itemRepository(orm);
  return {
    recordType: "acme.example.Item",
    readValues: async (recipient, recordId) => {
      const id = parseUuid(recordId);
      const [item] = id ? await items.findByIds([id]) : [];
      if (!item?.assigneeId) return null;
      const assignee = (await employees.read(recipient, [item.assigneeId])).get(item.assigneeId);
      if (!assignee) return null;
      return {
        values: {
          assigneeName: `${assignee.firstName} ${assignee.lastName}`,
          reference: item.reference,
          date: item.date ? (parseCalendarDate(item.date) ?? null) : null,
        },
        senderName: `${assignee.firstName} ${assignee.lastName}`,
      };
    },
    render: ({ assigneeName, reference, date }) => ({
      subject: `${assigneeName} reported a problem with ${reference}`,
      blocks: [
        {
          type: "paragraph",
          text: date
            ? `A problem was reported with ${reference} on ${date}.`
            : `A problem was reported with ${reference}.`,
        },
      ],
      action: { label: "Open the item", path: itemPath(reference), hint: "See the item." },
      reason: "you coordinate this item",
    }),
  };
}

/** The item's app page, by its reference. */
function itemPath(reference: string): string {
  return `/items/${encodeURIComponent(reference)}`;
}
