import type { EmailBlock } from "./renderEmail";

/** The longest text one block may carry; Broccoli's mail relay cuts the rest. */
export const MAX_BLOCK_TEXT_LENGTH = 1_000;

/** `text` as paragraphs that each fit in one block, split between words, so no text is cut. */
export function paragraphBlocks(text: string): EmailBlock[] {
  const blocks: EmailBlock[] = [];
  let rest = text.trim();
  while (rest.length > MAX_BLOCK_TEXT_LENGTH) {
    const space = rest.lastIndexOf(" ", MAX_BLOCK_TEXT_LENGTH);
    const end = space > 0 ? space : MAX_BLOCK_TEXT_LENGTH;
    blocks.push({ type: "paragraph", text: rest.slice(0, end) });
    rest = rest.slice(end).trimStart();
  }
  if (rest) blocks.push({ type: "paragraph", text: rest });
  return blocks;
}
