import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";

/**
 * The table one record type keeps its plain fields in, and the column of each field, so Broccoli
 * lists and saves them without the module repeating the mapping:
 * `recordStorage({ table: issues, id: issues.id, columns: { title: issues.title } })`.
 */
export interface RecordStorage<Table extends PgTable = PgTable> {
  table: Table;
  /** The record's primary key, one of the table's columns. */
  id: AnyPgColumn;
  /** The column of each field, by the field name its port uses; each one of the table's columns. */
  columns: Readonly<Record<string, AnyPgColumn>>;
}

/** A column of `table`, so a column of another table is a type error. */
type TableColumn<Table extends PgTable> = Table["_"]["columns"][keyof Table["_"]["columns"]];

/** Names a record type's table and its field columns once, checked against the table. */
export function recordStorage<Table extends PgTable>({
  table,
  id,
  columns,
}: {
  table: Table;
  id: TableColumn<Table>;
  columns: Readonly<Record<string, TableColumn<Table>>>;
}): RecordStorage<Table> {
  return { table, id, columns };
}
