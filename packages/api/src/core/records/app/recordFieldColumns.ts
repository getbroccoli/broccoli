import type { MoneyJson } from "@getbroccoli/sdk/money";
import type { Tx } from "@getbroccoli/sdk/db";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { getTableColumns, type SQL } from "drizzle-orm";
import { eq, ormOf, sql } from "@getbroccoli/sdk/db";
import type { FieldKind, RecordStorage } from "@getbroccoli/sdk/records";

/** A field's columns: one column, or a money field's minor and currency pair. */
export type FieldColumns =
  | { kind: "column"; column: AnyPgColumn }
  | { kind: "money"; minor: AnyPgColumn; currency: AnyPgColumn };

/** A field's column, or both columns of a money field, read from the type's storage. */
export function columnsOfField(
  storage: RecordStorage,
  field: string,
  kind: FieldKind,
): FieldColumns | undefined {
  if (kind === "money") {
    const pair = storage.money?.[field];
    if (!pair?.minor || !pair?.currency) return undefined;
    return { kind: "money", minor: pair.minor, currency: pair.currency };
  }
  const column = storage.columns[field];
  return column ? { kind: "column", column } : undefined;
}

/** The columns to lock for a save: each sent field's column or money pair. */
export function lockColumnsOf(
  fields: readonly { description: { name: string }; columns: FieldColumns }[],
): Record<string, AnyPgColumn | { minor: SQL; currency: AnyPgColumn }> {
  return Object.fromEntries(
    fields.map(({ description, columns }) => [
      description.name,
      columns.kind === "money"
        ? { minor: sql`${columns.minor}::text`, currency: columns.currency }
        : columns.column,
    ]),
  );
}

/** Writes each changed field's columns in one row update, under the row's lock. */
export async function writeFieldColumns(
  tx: Tx,
  storage: RecordStorage,
  id: string,
  changed: readonly { columns: FieldColumns; newValue: unknown }[],
): Promise<void> {
  const table: PgTable = storage.table;
  const properties = propertyKeysOf(table);
  const updates: Record<string, unknown> = {};
  for (const { columns, newValue } of changed) {
    if (columns.kind === "money") {
      const money = newValue as MoneyJson | null;
      updates[propertyKeyOf(properties, columns.minor)] = money ? BigInt(money.minor) : null;
      updates[propertyKeyOf(properties, columns.currency)] = money ? money.currency : null;
    } else {
      updates[propertyKeyOf(properties, columns.column)] = newValue;
    }
  }
  await ormOf(tx).update(table).set(updates).where(eq(storage.id, id));
}

/** Each column of the table under the property key Drizzle sets it by. */
function propertyKeysOf(table: PgTable): Map<AnyPgColumn, string> {
  return new Map(
    Object.entries(getTableColumns(table)).map(([property, column]) => [
      column as AnyPgColumn,
      property,
    ]),
  );
}

/** The property key Drizzle sets a column by, or its SQL name when it has none. */
function propertyKeyOf(properties: Map<AnyPgColumn, string>, column: AnyPgColumn): string {
  return properties.get(column) ?? column.name;
}
