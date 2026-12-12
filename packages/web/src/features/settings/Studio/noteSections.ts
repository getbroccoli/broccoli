/** One part of the agent's release note: a paragraph, or a list under an optional label. */
export type NoteSection =
  { kind: "text"; text: string } | { kind: "list"; label: string | null; items: string[] };

/**
 * Reads the agent's note: `## ` lines label the lists of `- `, `* ` or `• ` items after them, and
 * other lines are text. An older note of plain lines, with no label or item, is one list.
 */
export function noteSections(note: string): NoteSection[] {
  const lines = note.split("\n").map((line) => line.trim());
  const filled = lines.filter(Boolean);
  if (!filled.some((line) => line.startsWith("## ") || itemOf(line) !== null)) {
    return filled.length ? [{ kind: "list", label: null, items: filled }] : [];
  }
  const sections: NoteSection[] = [];
  let afterBlank = true;
  for (const line of lines) {
    const last = sections.at(-1);
    const item = itemOf(line);
    if (!line) afterBlank = true;
    else if (line.startsWith("## "))
      sections.push({ kind: "list", label: line.slice(3).trim(), items: [] });
    else if (item !== null && last?.kind === "list") last.items.push(item);
    else if (item !== null) sections.push({ kind: "list", label: null, items: [item] });
    else if (!afterBlank && last?.kind === "text") last.text += ` ${line}`;
    else if (!afterBlank && last?.kind === "list" && last.items.length)
      last.items[last.items.length - 1] += ` ${line}`;
    else sections.push({ kind: "text", text: line });
    if (line) afterBlank = false;
  }
  return sections;
}

function itemOf(line: string): string | null {
  return /^[-*•]\s+(.*)$/.exec(line)?.[1] ?? null;
}

/** The note's first line of summary text, as a History row shows it; null when the note has none. */
export function summaryLineOf(note: string): string | null {
  return (
    note
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line && !line.startsWith("## ") && itemOf(line) === null) ?? null
  );
}
