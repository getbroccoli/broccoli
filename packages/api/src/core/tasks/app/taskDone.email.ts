import { dateInLondon, formatShortDay } from "@getbroccoli/sdk/dates";

import type { EmailTemplate } from "../../../integrations/mail";
import type { TaskEmailContext } from "./taskEmailContext";

/** What the email to the person who asked for a task says once it is done. */
export interface TaskDoneValues {
  taskId: string;
  title: string;
  doneByName: string;
  doneAt: Date;
  /** What its assignee gave, as people read it ("Rejected — Clashes with the release week."). */
  result: string | null;
  /** The outcome its run gave the result, such as "Rejected"; null when its step gives none. */
  outcome: string | null;
}

export const TASK_DONE_TEMPLATE: EmailTemplate<TaskDoneValues & TaskEmailContext> = {
  name: "task_done",
  render: ({
    taskId,
    title,
    doneByName,
    doneAt,
    result,
    outcome,
    recipientEmail,
    linkOrigin,
    companyName,
  }) => {
    const link = `${linkOrigin}/tasks/${taskId}`;
    const resultLine =
      result === null ? [] : [{ type: "paragraph" as const, text: `Result: ${result}` }];
    return {
      subject:
        outcome === null
          ? `${doneByName} marked done: ${title}`
          : `${doneByName} decided: ${outcome} · ${title}`,
      blocks: [
        { type: "company", name: companyName },
        { type: "heading", text: title },
        {
          type: "paragraph",
          text: `Done by ${doneByName} on ${formatShortDay(dateInLondon(doneAt))}`,
        },
        ...resultLine,
        {
          type: "button",
          label: "Open task",
          link,
          hint: "It opens in Broccoli once you sign in.",
        },
        { type: "pasteLink", link },
      ],
      footer: `Sent to ${recipientEmail} because you asked for this task.`,
    };
  },
};
