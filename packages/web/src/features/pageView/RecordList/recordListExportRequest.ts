import { portFilterOf, type PortFilter, type RecordListFilter } from "@getbroccoli/web-sdk/pages";

/** What a record list's CSR export posts: its record type, conditions and visible columns. */
export interface RecordExportRequest {
  recordType: string;
  filter: PortFilter[];
  search?: string;
  order?: { field: string; direction: "ASC" | "DESC" };
  fields: string[];
}

/** The export request a list's current filters, chips, search, order and columns make. */
export function recordExportRequestOf({
  recordType,
  filter,
  chips,
  search,
  order,
  columns,
}: {
  recordType: string;
  filter: readonly RecordListFilter[];
  chips: readonly PortFilter[];
  search?: string;
  order?: { field: string; direction: "ASC" | "DESC" };
  columns: readonly string[];
}): RecordExportRequest {
  return {
    recordType,
    filter: [...filter.map(portFilterOf), ...chips],
    ...(search !== undefined && { search }),
    ...(order !== undefined && { order }),
    fields: [...columns],
  };
}

/** The message key a refused export shows: the row cap's sentence, or the general failure. */
export function recordExportErrorKeyOf(
  code: string | null | undefined,
): "processes.list.exportTooManyRows" | "processes.list.exportFailed" {
  return code === "too_many_rows"
    ? "processes.list.exportTooManyRows"
    : "processes.list.exportFailed";
}
