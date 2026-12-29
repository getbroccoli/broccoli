import { type CalendarDate, formatShortDay } from "@getbroccoli/sdk/dates";

import type { EmailTemplate } from "../../../integrations/mail";
import type { TaskEmailContext } from "./taskEmailContext";

/** What the reminder to the assignee of an overdue task says. */
export interface TaskOverdueValues {
  taskId: string;
  title: string;
  dueDate: CalendarDate;
}

export const TASK_OVERDUE_TEMPLATE: EmailTemplate<TaskOverdueValues & TaskEmailContext> = {
  name: "task_overdue",
  render: ({ taskId, title, dueDate, recipientEmail, linkOrigin, companyName }) => {
    const link = `${linkOrigin}/tasks/${taskId}`;
    return {
      subject: `Overdue: ${title}`,
      blocks: [
        { type: "company", name: companyName },
        { type: "heading", text: title },
        { type: "paragraph", text: `This was due ${formatShortDay(dueDate)} and is still open.` },
        {
          type: "button",
          label: "Open task",
          link,
          hint: "It opens in Broccoli once you sign in.",
        },
        { type: "pasteLink", link },
      ],
      footer: `Sent to ${recipientEmail} because this task is yours.`,
    };
  },
};
