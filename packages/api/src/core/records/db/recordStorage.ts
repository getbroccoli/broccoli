import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { eq, ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { RecordStorage } from "@getbroccoli/sdk/records";

/** Locks the record and reads its requested columns, or returns null when it is gone. */
export async function lockRecordRow(
  tx: Tx,
  storage: RecordStorage,
  id: string,
  columns: Readonly<Record<string, AnyPgColumn>> = storage.columns,
  lock: "update" | "share" = "update",
): Promise<Record<string, unknown> | null> {
  // Drizzle cannot select from a generic table type, only from a table.
  const table: PgTable = storage.table;
  const [row] = await ormOf(tx)
    .select({ id: storage.id, ...columns })
    .from(table)
    .where(eq(storage.id, id))
    .for(lock);
  return row ?? null;
}

export async function deleteRecordRow(tx: Tx, storage: RecordStorage, id: string): Promise<void> {
  const table: PgTable = storage.table;
  await ormOf(tx).delete(table).where(eq(storage.id, id));
}
