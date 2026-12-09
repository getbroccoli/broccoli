import { eq, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { ormOf, type Tx } from "@getbroccoli/sdk/db";
import type { RecordType } from "@getbroccoli/sdk/records";

import type { CustomField } from "../domain";
import { customFieldDefinitions } from "./customFieldDefinitionsTable";

/** The definitions the instance last loaded, read and replaced by one start at a time. */
export interface CustomFieldDefinitionRepository {
  /** Holds the definitions until the transaction ends, so instances starting together load one after another. */
  lock(): Promise<void>;
  findAll(): Promise<CustomField[]>;
  /** Stores each field's definition, replacing the one stored under its id. */
  save(fields: readonly CustomField[]): Promise<void>;
  /** Whether a record of the column's table holds a value of the field. */
  holdsValues(column: AnyPgColumn, fieldId: string): Promise<boolean>;
  /** Removes the field's definition, and nothing when no row has it. */
  delete(fieldId: string): Promise<void>;
}

export function customFieldDefinitionRepository(tx: Tx): CustomFieldDefinitionRepository {
  const orm = () => ormOf(tx);
  return {
    lock: async () => {
      // Bounded, so a stop never waits on another connection's lock for long; the start retries.
      await orm().execute(sql`set local lock_timeout = '5s'`);
      await orm().execute(sql`lock table ${customFieldDefinitions} in exclusive mode`);
    },
    findAll: async () => {
      const rows = await orm().select().from(customFieldDefinitions);
      return rows.map(({ moduleId, recordType, definition }) => ({
        ...definition,
        module: moduleId,
        recordType: recordType as RecordType,
      }));
    },
    save: async (fields) => {
      if (fields.length === 0) return;
      await orm()
        .insert(customFieldDefinitions)
        .values(
          fields.map(({ module, recordType, ...definition }) => ({
            fieldId: definition.id,
            moduleId: module,
            recordType,
            definition,
          })),
        )
        .onConflictDoUpdate({
          target: customFieldDefinitions.fieldId,
          set: {
            moduleId: sql`excluded.module_id`,
            recordType: sql`excluded.record_type`,
            definition: sql`excluded.definition`,
          },
        });
    },
    holdsValues: async (column, fieldId) => {
      const result = await orm().execute<{ held: boolean }>(
        sql`select exists (select 1 from ${column.table} where ${column} ? ${fieldId}) as held`,
      );
      return result.rows[0]!.held;
    },
    delete: async (fieldId) => {
      await orm().delete(customFieldDefinitions).where(eq(customFieldDefinitions.fieldId, fieldId));
    },
  };
}
