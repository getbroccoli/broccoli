import type { MarkdownAttachment } from "../../markdown";

/** The attachment ids named as UUIDs in Markdown, lowercased and sorted once each. */
export function attachmentIdsInMarkdown(text: string): string[] {
  const ids = new Set<string>();
  for (const match of text.matchAll(
    /attachment:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi,
  )) {
    ids.add(match[1]!.toLowerCase());
  }
  return [...ids].sort();
}

/** The record's attachments from the list and from a lookup, by lowercase id. */
export function mergeMarkdownAttachments(
  loaded: readonly MarkdownAttachment[],
  found: readonly MarkdownAttachment[] = [],
): MarkdownAttachment[] {
  const byId = new Map<string, MarkdownAttachment>();
  for (const { id, mimeType, url } of [...loaded, ...found]) {
    byId.set(id.toLowerCase(), { id, mimeType, url });
  }
  return [...byId.values()];
}
