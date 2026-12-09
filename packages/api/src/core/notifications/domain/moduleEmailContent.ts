import type {
  NotificationEmailBlock,
  NotificationEmailContent,
  NotificationEmailContext,
} from "@getbroccoli/sdk/notifications";

import type { EmailBlock, EmailContent } from "../../../integrations/mail";

/** The origin an action path is parsed against; `.invalid` never resolves, so it can only be checked. */
const INSTANCE_ORIGIN = "https://instance.invalid";

/**
 * A module's email in Broccoli's layout: the company line, its shared blocks, then its button and
 * paste link when it has an action, and the footer naming the recipient and the reason.
 */
export function moduleEmailContent(
  content: NotificationEmailContent,
  context: NotificationEmailContext,
): EmailContent {
  return {
    subject: content.subject.replace(/\s+/g, " ").trim(),
    blocks: [
      { type: "company", name: context.companyName },
      ...content.blocks.map(sharedBlock),
      ...(content.action ? actionBlocks(content.action, context.linkOrigin) : []),
    ],
    footer: `Sent to ${context.recipientEmail} because ${content.reason}.`,
  };
}

/** Why core refused a module's email: a block it does not share, or a link off the instance. */
export type ModuleEmailRefusal = "block_not_allowed" | "link_off_instance";

/** A module's email says something core will not send; the reason names no value. */
export class ModuleEmailRefusedError extends Error {
  constructor(readonly why: ModuleEmailRefusal) {
    super(`Module email refused: ${why}`);
    this.name = "ModuleEmailRefusedError";
  }
}

/** The block with only the fields its type declares, so nothing travels beside them. */
function sharedBlock(block: NotificationEmailBlock): EmailBlock {
  switch (block.type) {
    case "heading":
    case "paragraph":
      return { type: block.type, text: block.text };
    case "note":
      return { type: "note", text: block.text, author: block.author };
    default:
      throw new ModuleEmailRefusedError("block_not_allowed");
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
    throw new ModuleEmailRefusedError("link_off_instance");
  }
  const url = new URL(path, INSTANCE_ORIGIN);
  if (url.origin !== INSTANCE_ORIGIN) {
    throw new ModuleEmailRefusedError("link_off_instance");
  }
  return `${linkOrigin}${url.pathname}${url.search}${url.hash}`;
}
