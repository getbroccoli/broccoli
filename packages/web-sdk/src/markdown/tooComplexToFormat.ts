/**
 * The most block markers a line may nest, counting quotes and lists: past this the parsers' work
 * on one line grows far faster than its length.
 */
const MAX_NESTING = 100;

/**
 * The most emphasis, strikethrough and bracket characters a paragraph may hold: the parsers walk
 * every pair of them, so a long run of delimiters costs seconds. The longest ordinary description
 * stays far below it.
 */
const MAX_DELIMITERS = 3_000;

/**
 * The most characters a table's rows may pad to, counting each row at the widest row's width: the
 * parsers pad every row to that width, so one huge cell in a long table costs far more than its
 * length. The widest ordinary table stays far below it.
 */
const MAX_TABLE_PADDING = 200_000;

/**
 * Whether a text is too complex to format: nested block markers, delimiter runs that make the
 * Markdown parsers overflow the stack or block for seconds well within the field's length limit, or
 * tables whose padding grows past a sane budget. A linear scan before any parsing, so `<Markdown>`
 * can show such text as plain escaped text.
 */
export function tooComplexToFormat(text: string): boolean {
  let fence: { marker: string; size: number } | null = null;
  let delimiters = 0;
  // Four spaces start indented code only after a blank line; after a line of a paragraph, the line
  // continues it, and its delimiters still cost the parsers.
  let paragraph = false;
  let table: { rows: number; widest: number } | null = null;

  for (const line of text.split("\n")) {
    if (fence) {
      if (isFenceEnd(line, fence)) fence = null;
      continue;
    }

    // A fenced code block's content is text, whatever it holds.
    const opening = fenceStart(line);
    if (opening) {
      fence = opening;
      paragraph = false;
      table = null;
      continue;
    }

    if (line.trim() === "") {
      delimiters = 0;
      paragraph = false;
      table = null;
      continue;
    }

    if (/^ {4}/.test(line) && !paragraph) {
      table = null;
      continue;
    }

    if (line.includes("|")) {
      const rows: number = (table?.rows ?? 0) + 1;
      const widest: number = Math.max(table?.widest ?? 0, line.length);
      if (rows * widest > MAX_TABLE_PADDING) return true;
      table = { rows, widest };
    } else {
      table = null;
    }

    if (nestingOf(line) > MAX_NESTING) return true;

    delimiters += delimitersOf(line);
    if (delimiters > MAX_DELIMITERS) return true;
    paragraph = true;
  }

  return false;
}

/** How many block markers the line nests: quotes, and bullet and ordered list items. */
function nestingOf(line: string): number {
  let nesting = 0;
  for (const character of line) {
    if (character === ">") nesting++;
  }
  return nesting + (line.match(MARKERS)?.length ?? 0);
}

const MARKERS = /(?:^|\s)(?:[-+*]|\d{1,9}[.)])(?=\s)/g;

/** How many characters the parsers may pair up: emphasis, strikethrough and bracket delimiters. */
function delimitersOf(line: string): number {
  let delimiters = 0;
  for (const character of line) {
    if (character === "*" || character === "_" || character === "~" || character === "`") {
      delimiters++;
    }
  }
  return delimiters;
}

/** The fence `line` opens, if it does: three or more backticks or tildes, within three spaces. */
function fenceStart(line: string): { marker: string; size: number } | null {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!match) return null;

  const [, run, info = ""] = match;
  // A backtick fence's info string may not hold a backtick, or it is not a fence.
  if (run!.startsWith("`") && info.includes("`")) return null;

  return { marker: run![0]!, size: run!.length };
}

/** Whether `line` ends the fence `fence`: the same marker, at least as long, and nothing after. */
function isFenceEnd(line: string, fence: { marker: string; size: number }): boolean {
  const match = /^ {0,3}(`{3,}|~{3,}) *$/.exec(line);
  return match !== null && match[1]![0] === fence.marker && match[1]!.length >= fence.size;
}
