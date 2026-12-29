import { csvTextOf } from "@getbroccoli/sdk/csv";
import type { RecordExportRow } from "@getbroccoli/sdk/records";

/** A format's rows as a table: its headers, and each row's cells in their order. */
export interface RecordExportSheet {
  headers: string[];
  cells: (string | null)[][];
  /** The headers with a missing value, each with the number of rows it is missing on. */
  emptyColumns: { header: string; rowCount: number }[];
}

/** Reads the rows as a table; refuses rows whose headers differ, as their cells would shift. */
export function recordExportSheetOf(rows: readonly RecordExportRow[]): RecordExportSheet {
  const headers = Object.keys(rows[0] ?? {});
  const cells = rows.map((row, index) => {
    const own = Object.keys(row);
    if (own.length !== headers.length || own.some((header, at) => header !== headers[at])) {
      throw new Error(`Row ${index + 1} of a record export has other headers than the first row.`);
    }
    return Object.values(row);
  });
  const emptyColumns = headers.flatMap((header, at) => {
    const rowCount = cells.filter((row) => row[at] === null).length;
    return rowCount > 0 ? [{ header, rowCount }] : [];
  });
  return { headers, cells, emptyColumns };
}

/** The table as a CSV file, a missing value as an empty cell. */
export function recordExportCsvOf({ headers, cells }: RecordExportSheet): string {
  return csvTextOf([headers, ...cells.map((row) => row.map((cell) => cell ?? ""))]);
}
