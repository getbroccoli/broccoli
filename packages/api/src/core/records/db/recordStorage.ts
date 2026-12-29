import { type AnyPgColumn, getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { Column, is, SQL } from "drizzle-orm";
import { eq, ormOf, sql, type Orm, type Tx } from "@getbroccoli/sdk/db";
import type { RecordStorage } from "@getbroccoli/sdk/records";

/** A requested column, or a money field's pair of columns. */
type LockedColumn = AnyPgColumn | { minor: SQL; currency: AnyPgColumn };

/** Locks the record and reads its requested columns, or returns null when it is gone. */
export async function lockRecordRow(
  tx: Tx,
  storage: RecordStorage,
  id: string,
  columns: Readonly<Record<string, LockedColumn>> = storage.columns,
): Promise<Record<string, unknown> | null> {
  // Drizzle cannot select from a generic table type, only from a table.
  const table: PgTable = storage.table;
  const [row] = await ormOf(tx)
    .select({ id: storage.id, ...columns })
    .from(table)
    .where(eq(storage.id, id))
    .for("update");
  return row ?? null;
}

/** True when the database removed the row, including any module trigger checks. */
export async function deleteRecordRow(
  tx: Tx,
  storage: RecordStorage,
  id: string,
): Promise<boolean> {
  const table: PgTable = storage.table;
  const [deleted] = await ormOf(tx)
    .delete(table)
    .where(eq(storage.id, id))
    .returning({ id: storage.id });
  return deleted !== undefined;
}

/** Identifies the committed tuple a permission check reads, optionally holding it for an upload. */
export async function recordVersion(
  db: Orm | Tx,
  storage: RecordStorage,
  id: string,
  lock?: "share",
): Promise<string | undefined> {
  const table: PgTable = storage.table;
  const query = ormOf(db)
    .select({ version: sql<string>`tableoid::text || ':' || ctid::text || ':' || xmin::text` })
    .from(table)
    .where(eq(storage.id, id));
  const [row] = await (lock ? query.for(lock) : query);
  return row?.version;
}

/**
 * The names in `storage` of the columns a unique index, unique constraint or check of its table
 * covers, such as `name` for an index on `lower(name)`; none for one the table does not declare.
 */
export function fieldsOfConstraint(storage: RecordStorage, constraint: string): Set<string> {
  const { checks, columns, indexes, uniqueConstraints } = getTableConfig(storage.table);
  const covered = new Set([
    ...indexes.filter(({ config }) => config.name === constraint).flatMap(indexedColumns),
    ...uniqueConstraints
      .filter((unique) => unique.getName() === constraint)
      .flatMap((unique) => unique.columns.map(({ name }) => name)),
    ...columns.filter(({ uniqueName }) => uniqueName === constraint).map(({ name }) => name),
    ...checks.filter(({ name }) => name === constraint).flatMap(({ value }) => columnsIn(value)),
  ]);
  const fields = [
    ...Object.entries(storage.columns),
    ...Object.entries(storage.money ?? {}).flatMap(([field, { minor, currency }]) => [
      [field, minor] as const,
      [field, currency] as const,
    ]),
  ];
  return new Set(fields.flatMap(([field, column]) => (covered.has(column.name) ? [field] : [])));
}

function indexedColumns({ config }: { config: { columns: readonly object[] } }): string[] {
  return config.columns.flatMap((column) =>
    is(column, SQL) ? columnsIn(column) : "name" in column ? [String(column.name)] : [],
  );
}

/** The columns an SQL expression names, such as `name` in `lower(name)`. */
function columnsIn(expression: SQL): string[] {
  return expression.queryChunks.flatMap((chunk) =>
    is(chunk, SQL) ? columnsIn(chunk) : is(chunk, Column) ? [chunk.name] : [],
  );
}
