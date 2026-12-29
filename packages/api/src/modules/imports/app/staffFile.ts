import { readSpreadsheet } from "../../../utils";
import { checkSheets, type FileSheet, type SheetRefusal } from "../domain";

/** A staff file's sheets: a CSV file's one, or an Excel workbook's visible ones, within the limits. */
export async function readStaffFile(bytes: Uint8Array): Promise<FileSheet[] | SheetRefusal> {
  const sheets = await readSpreadsheet(bytes);
  return sheets === null ? "unsupported_file" : checkSheets(sheets);
}
