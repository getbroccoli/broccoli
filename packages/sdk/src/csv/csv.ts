/**
 * `rows` as an RFC 4180 CSV file: a UTF-8 BOM, comma-separated cells, and CRLF after every row
 * including the last. A cell holding a comma, quote or line break is quoted, its quotes doubled. Text
 * a spreadsheet would run as a formula gets an apostrophe first, which `withoutFormulaGuard` drops.
 */
export function csvTextOf(rows: readonly (readonly string[])[]): string {
  return `\uFEFF${rows.map((row) => `${row.map(csvCellOf).join(",")}\r\n`).join("")}`;
}

function csvCellOf(cell: string): string {
  const text = FORMULA_START.test(cell) && !SIGNED_NUMBER.test(cell) ? `'${cell}` : cell;
  return CSV_SPECIAL_CELL.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** An imported cell without the apostrophe an export put before its formula-like text. */
export function withoutFormulaGuard(cell: string): string {
  return cell.startsWith("'") && FORMULA_START.test(cell.slice(1)) ? cell.slice(1) : cell;
}

/** A spreadsheet runs a cell that starts with one of these; text with its own apostrophe before one is guarded too, so an import drops only the guard. */
const FORMULA_START = /^'*[=+\-@＝＋－＠\t\r\n]/;

/** A negative number or a phone number such as "+44 (0)20 7946 0958": digits run nothing. */
const SIGNED_NUMBER = /^[+-][\d ().]*$/;

/** A cell with a comma, quote or line break needs quoting. */
const CSV_SPECIAL_CELL = /[",\r\n]/;
