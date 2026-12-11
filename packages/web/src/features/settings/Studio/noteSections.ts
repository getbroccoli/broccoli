/** One part of the agent's release note: a paragraph, or a list under an optional label. */
export type NoteSection =
  { kind: "text"; text: string } | { kind: "list"; label: string | null; items: string[] };

/**
 * Reads the agent's note: `## ` lines label the lists of `- `, `* ` or `• ` items after them, and
 * other lines are text. An older note of plain lines, with no label or item, is one list.
 */
export function noteSections(note: string): NoteSection[] {
  const lines = note
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.some((line) => line.startsWith("## ") || itemOf(line) !== null)) {
    return lines.length ? [{ kind: "list", label: null, items: lines }] : [];
  }
  const sections: NoteSection[] = [];
  for (const line of lines) {
    const last = sections.at(-1);
    const item = itemOf(line);
    if (line.startsWith("## "))
      sections.push({ kind: "list", label: line.slice(3).trim(), items: [] });
    else if (item === null && last?.kind === "text") last.text += ` ${line}`;
    else if (item === null) sections.push({ kind: "text", text: line });
    else if (last?.kind === "list") last.items.push(item);
    else sections.push({ kind: "list", label: null, items: [item] });
  }
  return sections;
}

function itemOf(line: string): string | null {
  return /^[-*•]\s+(.*)$/.exec(line)?.[1] ?? null;
}
