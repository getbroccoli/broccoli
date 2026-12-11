/** The agent's note as the things it adds, a line each, without a leading list mark. */
export function noteBlocks(note: string): string[] {
  return note
    .split("\n")
    .map((line) => line.replace(/^\s*[-*•]\s+/, "").trim())
    .filter(Boolean);
}
