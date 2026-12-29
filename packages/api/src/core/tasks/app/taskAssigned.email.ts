import { type CalendarDate, formatShortDay } from "@getbroccoli/sdk/dates";

import type { EmailTemplate } from "../../../integrations/mail";
import type { TaskEmailContext } from "./taskEmailContext";

/** What the email to a task's assignee says. */
export interface TaskAssignedValues {
  taskId: string;
  title: string;
  description: string | null;
  dueDate: CalendarDate | null;
  /** The person who asked; null for a task a process gave. */
  askedByName: string | null;
  /** The task waits for an answer, such as approve or reject; its title does not say so. */
  asksForDecision: boolean;
}

export const TASK_ASSIGNED_TEMPLATE: EmailTemplate<TaskAssignedValues & TaskEmailContext> = {
  name: "task_assigned",
  render: ({
    taskId,
    title,
    description,
    dueDate,
    askedByName,
    asksForDecision,
    recipientEmail,
    linkOrigin,
    companyName,
  }) => {
    const link = `${linkOrigin}/tasks/${taskId}`;
    const lead = askedByName
      ? `${askedByName} asked you${asksForDecision ? " to decide" : ""}`
      : `New ${asksForDecision ? "decision" : "task"}`;
    return {
      subject: `${lead}: ${title}`,
      blocks: [
        { type: "company", name: companyName },
        { type: "heading", text: title },
        ...(description ? [{ type: "paragraph" as const, text: description }] : []),
        ...(dueDate
          ? [{ type: "paragraph" as const, text: `Due ${formatShortDay(dueDate)}` }]
          : []),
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
