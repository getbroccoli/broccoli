import type {
  NotificationEmailContent,
  NotificationEmailContext,
} from "@broccoli/sdk/notifications";

import type { EmailBlock, EmailContent } from "../../../integrations/mail";

/** The origin an action path is parsed against; `.invalid` never resolves, so it can only be checked. */
const INSTANCE_ORIGIN = "https://instance.invalid";

/**
 * A module's email in Broccoli's layout: the company line, its blocks, then its button and paste
 * link when it has an action, and the footer naming the recipient and the reason.
 */
export function moduleEmailContent(
  content: NotificationEmailContent,
  context: NotificationEmailContext,
): EmailContent {
  return {
    subject: content.subject.replace(/\s+/g, " ").trim(),
    blocks: [
      { type: "company", name: context.companyName },
      ...content.blocks,
      ...(content.action ? actionBlocks(content.action, context.linkOrigin) : []),
    ],
    footer: `Sent to ${context.recipientEmail} because ${content.reason}.`,
  };
}

/** The action path would leave the instance, so nothing is sent. */
export class ModuleEmailRefusedError extends Error {
  constructor() {
    super("The action path is not on this instance");
    this.name = "ModuleEmailRefusedError";
  }
}

function actionBlocks(
  action: NonNullable<NotificationEmailContent["action"]>,
  linkOrigin: string,
): EmailBlock[] {
  const link = linkOnInstance(action.path, linkOrigin);
  return [
    { type: "button", label: action.label, link, hint: action.hint },
    { type: "pasteLink", link },
  ];
}

/** The path on the instance, keeping a sandbox's empty origin root-relative; refuses a foreign link. */
function linkOnInstance(path: string, linkOrigin: string): string {
  if (!path.startsWith("/") || path[1] === "/" || path[1] === "\\") {
    throw new ModuleEmailRefusedError();
  }
  const url = new URL(path, INSTANCE_ORIGIN);
  if (url.origin !== INSTANCE_ORIGIN) throw new ModuleEmailRefusedError();
  return `${linkOrigin}${url.pathname}${url.search}${url.hash}`;
}
