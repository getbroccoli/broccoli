import type { SQL } from "drizzle-orm";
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
  /** The column of each non-money field, by the field name its port uses; each one of the table's columns. */
  columns: Readonly<Record<string, AnyPgColumn>>;
  /** The two columns of each money field, by the field name its port uses; each one of the table's columns. */
  money?: Readonly<Record<string, { minor: AnyPgColumn; currency: AnyPgColumn }>>;
  /** The SQL value of each formula field a list filters, sorts or groups by, by its field name. */
  expressions?: Readonly<Record<string, SQL>>;
}

/** A column of `table`, so a column of another table is a type error. */
type TableColumn<Table extends PgTable> = Table["_"]["columns"][keyof Table["_"]["columns"]];

/** A money field's column pair of `table`, so a column of another table is a type error. */
type TableMoneyColumns<Table extends PgTable> = {
  minor: TableColumn<Table>;
  currency: TableColumn<Table>;
};

/** Names a record type's table and its field columns once, checked against the table. */
export function recordStorage<Table extends PgTable>({
  table,
  id,
  columns,
  money,
  expressions,
}: {
  table: Table;
  id: TableColumn<Table>;
  columns: Readonly<Record<string, TableColumn<Table>>>;
  money?: Readonly<Record<string, TableMoneyColumns<Table>>>;
  expressions?: Readonly<Record<string, SQL>>;
}): RecordStorage<Table> {
  return { table, id, columns, ...(money && { money }), ...(expressions && { expressions }) };
}
