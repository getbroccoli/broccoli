import { type ReactNode, useEffect, useEffectEvent } from "react";

import { CREATED_BY, type ListField } from "../listField";
import type { ListRow } from "./RecordListRows";

/** What a list's own screen draws for a row, by the field or own column it draws. */
export type RowCells = Readonly<Record<string, (id: string) => ReactNode>>;

/** A column of the list's own screen, which the record type has no field for. */
export type OwnColumn = {
  name: string;
  label: string;
  /** The field it stands before; last when absent or while that field's column is hidden. */
  before?: string;
};

/** The list's fields with its own columns among them; those never sort, filter or group. */
export function withOwnColumns(
  fields: ListField[],
  ownColumns: readonly OwnColumn[] = [],
): ListField[] {
  if (fields.length === 0) return fields;
  return ownColumns.reduce((placed, { name, label, before }) => {
    const index = placed.findIndex((field) => field.name === before);
    return placed.toSpliced(index < 0 ? placed.length : index, 0, { ...CREATED_BY, name, label });
  }, fields);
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
