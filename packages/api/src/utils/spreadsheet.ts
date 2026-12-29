import { withoutFormulaGuard } from "@getbroccoli/sdk/csv";

import { parseCsv } from "./csv";
import { parseXlsx } from "./xlsx";

/** A sheet of a spreadsheet file, its rows of cells as a spreadsheet shows them; a CSV's has no name. */
export interface SpreadsheetSheet {
  name: string | null;
  rows: string[][];
}

/** A CSV file's one sheet, or an Excel workbook's visible ones; null when the file is neither. */
export async function readSpreadsheet(bytes: Uint8Array): Promise<SpreadsheetSheet[] | null> {
  const sheets = isExcelWorkbook(bytes) ? await parseXlsx(bytes) : csvSheet(bytes);
  // An export opened in Excel and saved as a workbook still holds its apostrophes.
  return (
    sheets?.map(({ name, rows }) => ({
      name,
      rows: rows.map((row) => row.map(withoutFormulaGuard)),
    })) ?? null
  );
}

/** Every Excel workbook is a ZIP archive, which starts with this signature. */
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];

function isExcelWorkbook(bytes: Uint8Array): boolean {
  return ZIP_SIGNATURE.every((byte, index) => bytes[index] === byte);
}

/**
 * A CSV file as one sheet without a name, each cell as a spreadsheet would show it; null when it
 * is not text. Excel cells need no such reading: a formula cell reads its saved value.
 */
function csvSheet(bytes: Uint8Array): SpreadsheetSheet[] | null {
  const rows = parseCsv(bytes)
    ?.map((row) => row.map(displayedText))
    .filter((row) => row.some((cell) => cell !== ""));
  return rows === undefined ? null : [{ name: null, rows }];
}

/**
 * Formula text worked out, never evaluated or fetched: a quoted text such as `="00123"`, which
 * keeps its leading zeros in Excel, a HYPERLINK's literal label, or its literal link without one;
 * blank for any other formula, whose result is unknown.
 */
function displayedText(cell: string): string {
  if (!cell.startsWith("=")) {
    return cell;
  }
  const hyperlink = HYPERLINK.exec(cell);
  const shown = QUOTED_TEXT.exec(cell)?.[1] ?? hyperlink?.[2] ?? hyperlink?.[1] ?? "";
  return shown.replaceAll('""', '"').trim();
}

const QUOTED_TEXT = /^=\s*"((?:[^"]|"")*)"\s*$/;
const HYPERLINK = /^=\s*HYPERLINK\s*\(\s*"((?:[^"]|"")*)"\s*(?:[,;]\s*"((?:[^"]|"")*)"\s*)?\)$/i;
