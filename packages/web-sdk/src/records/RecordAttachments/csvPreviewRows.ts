/** The most rows of a CSV the preview shows. */
export const MAX_PREVIEW_ROWS = 50;
/** The most columns of a CSV the preview shows. */
const MAX_PREVIEW_COLUMNS = 50;
/** The most characters of a CSV cell the preview shows. */
const MAX_PREVIEW_CELL_CHARS = 1_000;

/**
 * The first rows of a CSV as text cells, or null when its quoting or bounds are beyond the preview.
 * Rows past the row cap are checked and then dropped.
 */
export function csvPreviewRows(text: string): { rows: string[][]; truncated: boolean } | null {
  const reader: CsvReader = {
    rows: [],
    row: [],
    cell: "",
    inQuotes: false,
    closedQuote: false,
    truncated: false,
  };
  // A spreadsheet's UTF-8 BOM is not part of its first header cell.
  const source = text.startsWith("\uFEFF") ? text.slice(1) : text;
  for (let index = 0; index < source.length;) {
    const next = readCharacter(reader, source, index);
    if (next === null) return null;
    index = next;
  }
  if (reader.inQuotes) return null;
  const unfinishedRow = reader.closedQuote || reader.cell !== "" || reader.row.length > 0;
  if (unfinishedRow && (!finishCell(reader) || !finishRow(reader))) return null;
  return { rows: reader.rows, truncated: reader.truncated };
}

/** Whether a MIME type names a CSV, ignoring any parameters such as its charset. */
export function isCsvMimeType(mimeType: string): boolean {
  return (mimeType.split(";")[0] ?? "").trim().toLowerCase() === "text/csv";
}

type CsvReader = {
  rows: string[][];
  row: string[];
  cell: string;
  inQuotes: boolean;
  closedQuote: boolean;
  truncated: boolean;
};

/** Reads one character outside quotes, answering the next index or null on malformed quoting. */
function readCharacter(reader: CsvReader, source: string, index: number): number | null {
  const character = source[index]!;
  if (reader.inQuotes) return readQuotedCharacter(reader, source, index, character);
  if (reader.closedQuote && !isCellSeparator(character)) return null;
  if (character === '"') {
    if (reader.cell !== "") return null;
    reader.inQuotes = true;
    return index + 1;
  }
  if (character === ",") return finishCell(reader) ? index + 1 : null;
  if (character === "\r" || character === "\n") {
    if (!finishCell(reader) || !finishRow(reader)) return null;
    return index + (character === "\r" && source[index + 1] === "\n" ? 2 : 1);
  }
  reader.cell += character;
  return index + 1;
}

/** Reads one character inside quotes, where a doubled quote is a quote and a line break stays text. */
function readQuotedCharacter(
  reader: CsvReader,
  source: string,
  index: number,
  character: string,
): number {
  if (character !== '"') {
    reader.cell += character;
    return index + 1;
  }
  if (source[index + 1] === '"') {
    reader.cell += '"';
    return index + 2;
  }
  reader.inQuotes = false;
  reader.closedQuote = true;
  return index + 1;
}

function isCellSeparator(character: string): boolean {
  return character === "," || character === "\n" || character === "\r";
}

function finishCell(reader: CsvReader): boolean {
  if (reader.cell.length > MAX_PREVIEW_CELL_CHARS) return false;
  reader.row.push(reader.cell);
  reader.cell = "";
  reader.closedQuote = false;
  return true;
}

function finishRow(reader: CsvReader): boolean {
  if (reader.row.length > MAX_PREVIEW_COLUMNS) return false;
  if (reader.rows.length < MAX_PREVIEW_ROWS) reader.rows.push(reader.row);
  else reader.truncated = true;
  reader.row = [];
  return true;
}
