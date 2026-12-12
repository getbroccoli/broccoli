/** Whether any inline attachment image still needs its record's attachment metadata. */
export function hasUnloadedMarkdownImages(
  text: string,
  attachments: readonly { id: string }[],
): boolean {
  const loaded = new Set(attachments.map(({ id }) => id.toLowerCase()));
  const images = /!\[(?:\\[^\n]|[^\\\]\n])*\]\(\s*<?attachment:([0-9a-f-]{36})(?=[>\s)])/gi;
  for (const [, id] of text.matchAll(images)) {
    if (id && !loaded.has(id.toLowerCase())) return true;
  }
  return false;
}
