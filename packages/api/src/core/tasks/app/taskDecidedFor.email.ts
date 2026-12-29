import { paragraphBlocks, type EmailTemplate } from "../../../integrations/mail";
import type { TaskEmailContext } from "./taskEmailContext";

/** What the email to an assignee says when someone decided one of their tasks for them. */
export interface TaskDecidedForValues {
  taskId: string;
  title: string;
  doneByName: string;
  /** The result they gave, as people read it, such as "Partly approved". */
  outcome: string;
  comment: string;
}

export const TASK_DECIDED_FOR_TEMPLATE: EmailTemplate<TaskDecidedForValues & TaskEmailContext> = {
  name: "task_decided_for",
  render: ({
    taskId,
    title,
    doneByName,
    outcome,
    comment,
    recipientEmail,
    linkOrigin,
    companyName,
  }) => {
    const link = `${linkOrigin}/tasks/${taskId}`;
    return {
      subject: `${doneByName} decided ${title} for you`,
      blocks: [
        { type: "company", name: companyName },
        { type: "heading", text: title },
        { type: "paragraph", text: `${doneByName} decided ${title} for you: ${outcome}.` },
        ...paragraphBlocks(comment),
        {
          type: "button",
          label: "Open task",
          link,
          hint: "It opens in Broccoli once you sign in.",
        },
        { type: "pasteLink", link },
      ],
      footer: `Sent to ${recipientEmail} because someone decided this task for you.`,
    };
  },
};
