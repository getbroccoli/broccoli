import { markdownUrl } from "./markdownUrl";

/** One of a record's attachments that an image may show, whose `url` is its same-origin path. */
export type MarkdownAttachment = { id: string; mimeType: string; url: string };

export type MarkdownImage =
  { kind: "IMAGE"; url: string } | { kind: "LINK"; url: string } | { kind: "TEXT" };

/** The attachment prefix in a Markdown image address, which names a record's attachment. */
const ATTACHMENT_PREFIX = "attachment:";
/** The attachment types shown inline; every other type is shown as a link. */
export const IMAGE_MIME_TYPES = ["image/png", "image/jpeg"];

/** The normalized attachment id in an image address, when it has one. */
export function attachmentImageId(src: string): string | undefined {
  if (src.slice(0, ATTACHMENT_PREFIX.length).toLowerCase() !== ATTACHMENT_PREFIX) return;
  return src.slice(ATTACHMENT_PREFIX.length).trim().toLowerCase();
}

/** Says how to draw a Markdown image's `src`, using only the record's own attachments. */
export function imageOf(
  src: string,
  attachments: readonly MarkdownAttachment[] | undefined,
): MarkdownImage {
  const id = attachmentImageId(src);
  if (id === undefined) {
    const url = markdownUrl(src, "src");
    return url ? { kind: "LINK", url } : { kind: "TEXT" };
  }

  const attachment = attachments?.find((it) => it.id.toLowerCase() === id);
  if (!attachment || !isSameOriginPath(attachment.url)) return { kind: "TEXT" };
  if (!IMAGE_MIME_TYPES.includes(attachment.mimeType.toLowerCase())) {
    return { kind: "LINK", url: attachment.url };
  }

  return { kind: "IMAGE", url: attachment.url };
}

/** Markdown for an image stored as an attachment, with its file name as the alt text. */
export function imageMarkdownOf(name: string, id: string): string {
  const alt = name.replace(/[[\]\\]/g, "\\$&").replace(/[\r\n]+/g, " ");
  return `![${alt}](${ATTACHMENT_PREFIX}${id})`;
}

/** A same-origin path starts with one `/`; `//host` is another origin. */
function isSameOriginPath(url: string) {
  return url.startsWith("/") && !url.startsWith("//") && !/[\\\t\n\r]/.test(url);
}
