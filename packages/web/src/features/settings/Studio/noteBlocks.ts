export type NoteBlock = { kind: "text" | "label" | "check"; text: string };

/**
 * The agent's release note as blocks: `## ` lines are group labels, list lines (`- `, `* `, `• `)
 * are checks, any other line is plain text, so an older note still reads.
 */
export function noteBlocks(note: string): NoteBlock[] {
  return note
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line): NoteBlock => {
      if (line.startsWith("## ")) return { kind: "label", text: line.slice(3).trim() };
      const item = /^[-*•]\s+(.*)$/.exec(line);
      return item ? { kind: "check", text: item[1]! } : { kind: "text", text: line };
    });
}
