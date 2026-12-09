import { jsonb, type AnyPgColumn } from "drizzle-orm/pg-core";

import type { CustomFieldValues } from "../customFields";
import { anyOf, type Orm, ormOf, type Tx } from "../db";
import { parseUuid } from "../uuid";
import type { RecordCustomFields, RecordPort } from "./recordTypeRegistration";

/** The column where a module's records keep custom field values by field id. */
export function customFieldsColumn() {
  return jsonb("fields").$type<CustomFieldValues>().notNull().default({});
}

/**
 * What core needs to describe a module's records to Settings and to read their custom field
 * values, taken from the module's own record port before core adds any fields to it.
 */
export function recordCustomFields<Id extends AnyPgColumn, Fields extends AnyPgColumn>({
  port,
  id,
  column,
}: {
  /** The module's port, whose fields Settings lists as built-in. */
  port: RecordPort;
  /** The table's id column, which every read selects with the values. */
  id: Id;
  /** The `customFieldsColumn()` holding the values. */
  column: Fields;
}): RecordCustomFields {
  return {
    label: port.labelPlural,
    builtInFields: port.fields,
    hasList: false,
    read: async (db: Orm | Tx, ids) => {
      const uuids = ids.flatMap((value) => parseUuid(value) ?? []);
      if (uuids.length === 0) return new Map();
      const rows = await ormOf(db)
        .select({ id, fields: column })
        .from(column.table)
        .where(anyOf(id, uuids));
      return new Map(rows.map(({ id, fields }) => [id, fields]));
    },
    column,
  };
}
