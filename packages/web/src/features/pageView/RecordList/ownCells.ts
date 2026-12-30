import { type ReactNode, useEffect, useEffectEvent } from "react";

import { CREATED_BY, type ListField } from "../listField";
import type { ListRow } from "./RecordListRows";

/** What a list's own screen draws for a row, by the field or own column it draws. */
export type RowCells = Readonly<Record<string, (id: string) => ReactNode>>;

/** A column of the list's own screen, which the record type has no field for; `columns` names it. */
export type OwnColumn = {
  name: string;
  label: string;
  /** The fields a CSV export writes for it; none when absent. */
  fields?: readonly string[];
};

/** The fields a list may show: the record type's, and its own columns, which never sort, filter or group. */
export function withOwnColumns(
  fields: ListField[],
  ownColumns: readonly OwnColumn[] = [],
): ListField[] {
  // Until the record type is read there is nothing to show.
  if (fields.length === 0) return fields;
  return [...fields, ...ownColumns.map(({ name, label }) => ({ ...CREATED_BY, name, label }))];
}

/** The fields a CSV export writes: each column's, then the one the rows are grouped by. */
export function exportFieldsOf(
  columns: readonly ListField[],
  ownColumns: readonly OwnColumn[] = [],
  group?: string,
): string[] {
  const drawn = new Map(ownColumns.map(({ name, fields = [] }) => [name, fields]));
  const fields = columns.flatMap(({ name }) => drawn.get(name) ?? [name]);
  return [...new Set(group ? [...fields, group] : fields)];
}

/** Tells the list's own screen which rows show, so it reads what their cells need. */
export function useRowsShown(
  rows: readonly ListRow[] | undefined,
  onRowsShown: ((ids: string[]) => void) | undefined,
) {
  const tell = useEffectEvent((ids: string[]) => onRowsShown?.(ids));
  const shown = JSON.stringify(rows?.map(({ id }) => id) ?? []);
  useEffect(() => tell(JSON.parse(shown) as string[]), [shown]);
}
